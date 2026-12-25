'use server';

import { revalidatePath } from 'next/cache';
import { isUuid } from '@/lib/utils';
import { billingProfileSchema, resolveTaxNumber, type BillingProfileInput } from '@/modules/billing/billing-profile';
import { writeBillingProfile } from '@/modules/billing/billing-profile-write';
import { accountNumberIn, normalizeCorrectionReason, parseExtensionPayment, PAYMENT_ERRORS, paymentErrorField, type ExtensionPaymentInput } from '@/modules/billing/extension-payment';
import { extensionEndFromDay, extensionError, extensionOutcome, extensionSuccessMessage, normalizeExtensionNote } from '@/modules/billing/manual-extension';
import { parseRefund, REFUND_ERRORS, refundErrorField, type RefundInput } from '@/modules/billing/refund';
import { ActionError, ForbiddenError, assertNoDbError, runAction, type ActionResult } from '@/platform/actions';
import { requirePermission, requireSuperAdmin } from '@/platform/auth/session';
import { refreshPublicSite } from '@/site-editor/cache';

/**
 * P6-2 · Ödeme / abonelik eylemleri. Gerçek tahsilat YOKTUR; çevrimiçi ödeme kilidi (accept_online_payments) buradan
 * değiştirilemez. Güvenlik kararı veritabanındadır (RLS ve fonksiyon içi denetim); buradaki denetimler erken reddeder.
 */

const missingRelation = (error: { code?: string } | null | undefined) => ['PGRST205', 'PGRST202', '42P01', '42883'].includes(error?.code ?? '');

/** Ofis fatura bilgisi (yalnız billing.manage — ofis sahibi). Kurum kimliği oturumdan gelir; girdide yoktur. */
export async function saveBillingProfile(raw: BillingProfileInput): Promise<ActionResult<null>> {
  return runAction(async () => {
    const ctx = await requirePermission('billing.manage');
    const input = billingProfileSchema.parse(raw);
    const existing = await ctx.supabase.from('org_billing_profiles').select('tax_kind, tax_number').eq('organization_id', ctx.org.id).maybeSingle();
    if (missingRelation(existing.error)) throw new ActionError('Fatura bilgisi henüz etkin değil (bekleyen veritabanı güncellemesi).', 'billing_unavailable');
    assertNoDbError(existing.error);
    const taxNumber = resolveTaxNumber(input, existing.data);
    if (!taxNumber) {
      throw new ActionError('Lütfen işaretli alanları kontrol edin.', 'validation', { tax_number: [input.tax_kind === 'tckn' ? 'TCKN zorunludur.' : 'VKN zorunludur.'] });
    }
    const values = {
      legal_name: input.legal_name,
      tax_kind: input.tax_kind,
      tax_number: taxNumber,
      tax_office: input.tax_office,
      city: input.city,
      district: input.district,
      address_line: input.address_line,
      billing_email: input.billing_email,
    };
    // İlk kayıtta eşzamanlı ekleme 23505 alırsa bir kez güncellemeyle yeniden denenir (B-4)
    const { error } = await writeBillingProfile(Boolean(existing.data), {
      insert: () => ctx.supabase.from('org_billing_profiles').insert({ organization_id: ctx.org.id, ...values }),
      update: () => ctx.supabase.from('org_billing_profiles').update(values).eq('organization_id', ctx.org.id),
    });
    assertNoDbError(error);
    revalidatePath('/admin/abonelik');
    return null;
  }, 'Fatura bilgisi kaydedildi.');
}

/** Fatura bilgisini siler (KVKK: veri sahibinin talebi). Yalnız billing.manage. */
export async function deleteBillingProfile(): Promise<ActionResult<null>> {
  return runAction(async () => {
    const ctx = await requirePermission('billing.manage');
    const { error } = await ctx.supabase.from('org_billing_profiles').delete().eq('organization_id', ctx.org.id);
    if (missingRelation(error)) throw new ActionError('Fatura bilgisi henüz etkin değil (bekleyen veritabanı güncellemesi).', 'billing_unavailable');
    assertNoDbError(error);
    revalidatePath('/admin/abonelik');
    return null;
  }, 'Fatura bilgisi silindi.');
}

const EXTEND_ERRORS: Record<string, string> = {
  forbidden: 'Dönem uzatma yalnız iki adımlı doğrulanmış platform yöneticisine açıktır.',
  not_found: 'Organizasyon bulunamadı.',
  org_not_active: 'Askıdaki ofisin aboneliği uzatılamaz; önce ofisi etkinleştirin.',
  invalid_period_end: 'Dönem sonu bugünden sonra ve en çok 400 gün ileride olmalıdır.',
  not_forward: 'Yeni dönem sonu mevcut dönem sonundan sonra olmalıdır.',
  no_active_subscription: 'Etkin abonelik yok (süresi bitmiş ya da iptal edilmiş). Önce "Plan ve abonelik" ile plan atayın.',
  ...PAYMENT_ERRORS,
  invalid_note: 'Not en çok 500 karakter olabilir; görünmez denetim, yön denetim ya da görünmez biçim karakteri içeremez.',
  note_personal: 'Notta IBAN ya da kart numarası var; kişisel bilgi yazmayın.',
  extension_not_applied: 'Uzatma uygulanmadı; hiçbir kayıt yazılmadı. Sayfayı yenileyip tekrar deneyin.',
};

/** Alanı belli olan ret, formda o alanın altında gösterilir */
const paymentError = (code: string, message: string) => {
  const field = paymentErrorField(code);
  return new ActionError(message, code, field ? { [field]: [message] } : undefined);
};
const EXTENSION_UNAVAILABLE = 'Dönem uzatma kapalı: ödeme bilgisinin yazılacağı veritabanı güncellemesi (extension_type) henüz uygulanmadı. Hiçbir kayıt yazılmadı.';

/**
 * Konsol: elle dönem uzatma (havale / EFT). Yalnız süper yönetici ve aal2 oturum. Olay kimliğini VERİTABANI üretir;
 * olay platform_apply_payment_event üzerinden uygulanır (PX). Gün İstanbul günü, o günün sonu kaydedilir.
 * Tür zorunludur; "havaleyle ödendi"de tutar ve ödeme tarihi de. Hepsi uzatmayla aynı işlemde yazılır (bekleyen geçiş UT);
 * yazılacak yer yoksa uzatma da yapılmaz.
 */
export async function extendSubscription(
  orgId: string,
  day: string,
  payment: ExtensionPaymentInput,
  note?: string | null,
): Promise<ActionResult<{ periodEnd: string; status: string | null }>> {
  const res = await runAction(async () => {
    const session = await requireSuperAdmin();
    if (session.mfa.aal !== 'aal2') throw new ForbiddenError(EXTEND_ERRORS.forbidden);
    if (!isUuid(orgId)) throw new ActionError('Organizasyon bulunamadı.', 'not_found');
    const p = parseExtensionPayment(payment);
    if (!p.ok) throw paymentError(p.code, p.error);
    const end = extensionEndFromDay(day);
    const invalid = extensionError(end, null);
    if (invalid || !end) throw new ActionError(invalid ?? 'Geçerli bir dönem sonu günü seçin.', 'invalid_period_end', { period_end: [invalid ?? ''] });
    const n = normalizeExtensionNote(note);
    if (!n.ok) throw new ActionError(n.error, 'invalid_note', { note: [n.error] });
    if (n.value && accountNumberIn(n.value)) throw new ActionError(EXTEND_ERRORS.note_personal, 'note_personal', { note: [EXTEND_ERRORS.note_personal] });
    const { data, error } = await session.supabase.rpc('platform_extend_subscription_typed', {
      p_org: orgId,
      p_period_end: end.toISOString(),
      p_type: p.value.type,
      ...(p.value.amount ? { p_amount: p.value.amount } : {}),
      ...(p.value.paidOn ? { p_paid_on: p.value.paidOn } : {}),
      ...(p.value.documentNo ? { p_document_no: p.value.documentNo } : {}),
      ...(n.value ? { p_note: n.value } : {}),
    });
    if (error?.code === 'PGRST202') throw new ActionError(EXTENSION_UNAVAILABLE, 'extension_unavailable');
    const known = error?.message ? EXTEND_ERRORS[error.message] : undefined;
    if (known) throw paymentError(error!.message, known);
    assertNoDbError(error);
    // İzin listesi: yalnız 'applied' başarıdır. Askıdaki ofis (ret denetime yazıldı, veri değişmedi) özel metinle; null /
    // bilinmeyen sonuç uygulanmamış sayılır. Önbellek tazeleme ve başarı yalnız 'applied' sonrası.
    const outcome = extensionOutcome(data);
    if (!outcome.ok) throw new ActionError(EXTEND_ERRORS[outcome.code], outcome.code);
    refreshPublicSite(orgId);
    revalidatePath('/platform', 'layout');
    return { periodEnd: outcome.periodEnd ?? end.toISOString(), status: outcome.status };
  }, 'Dönem uzatıldı.');
  // Uzatma sonrası gerçek durum: ileri tarihli başarısız ödeme varsa abonelik past_due kalabilir; kullanıcıya açıkça söylenir
  return res.ok ? { ...res, message: extensionSuccessMessage(res.data.status) } : res;
}

const CORRECT_ERRORS: Record<string, string> = {
  ...PAYMENT_ERRORS,
  forbidden: 'Düzeltme yalnız iki adımlı doğrulanmış platform yöneticisine açıktır.',
  not_correctable: 'Bu kayıt düzeltilemez (türü seçilmemiş eski uzatma ya da silinmiş ofisin saklanan kaydı).',
  correction_conflict: 'Bu kayıt siz bakarken düzeltildi. Sayfa yenilendi; son hâline bakıp gerekirse yeniden düzeltin.',
  correction_unchanged: 'Yeni değerler geçerli kayıtla aynı; düzeltme eklenmedi.',
  refund_blocks_free: 'Bu ödemenin iade kaydı var; ücretsize çevrilemez. İade yanlışsa önce onu geçersiz sayın.',
  amount_below_refunds: 'Tutar, bu ödeme için yapılan iadelerin toplamından küçük olamaz.',
  paid_on_after_refund: 'Ödeme tarihi, bu ödemenin ilk iadesinden sonra olamaz.',
};

/**
 * Konsol: elle uzatmanın yanlış girilmiş ödeme bilgisini düzeltir. Özgün kayıt değişmez; düzeltme ayrı kayıt olarak eklenir ve dönemi
 * değiştirmez. `expectedSeq`: ekranda görülen son düzeltmenin sırası (yoksa 0); arada başka düzeltme eklendiyse reddedilir.
 */
export async function correctExtension(eventId: string, expectedSeq: number, payment: ExtensionPaymentInput, reason: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const session = await requireSuperAdmin();
    if (session.mfa.aal !== 'aal2') throw new ForbiddenError(CORRECT_ERRORS.forbidden);
    if (!isUuid(eventId) || !Number.isSafeInteger(expectedSeq) || expectedSeq < 0) throw new ActionError(CORRECT_ERRORS.not_correctable, 'not_correctable');
    const p = parseExtensionPayment(payment);
    if (!p.ok) throw paymentError(p.code, p.error);
    const r = normalizeCorrectionReason(reason);
    if (!r.ok) throw paymentError(r.code, r.error);
    const { error } = await session.supabase.rpc('platform_correct_extension', {
      p_event: eventId,
      p_expected_seq: expectedSeq,
      p_type: p.value.type,
      p_amount: p.value.amount,
      p_paid_on: p.value.paidOn,
      p_document_no: p.value.documentNo,
      p_reason: r.value,
    });
    if (error?.code === 'PGRST202') throw new ActionError('Düzeltme henüz etkin değil (bekleyen veritabanı güncellemesi extension_type).', 'extension_unavailable');
    const known = error?.message ? CORRECT_ERRORS[error.message] : undefined;
    if (known) throw paymentError(error!.message, known);
    assertNoDbError(error);
    revalidatePath('/platform', 'layout');
    return null;
  }, 'Düzeltme eklendi. Özgün kayıt değişmedi.');
}

const REFUND_FORBIDDEN = 'İade kaydı yalnız iki adımlı doğrulanmış platform yöneticisine açıktır.';
const REFUND_UNAVAILABLE = 'İade kaydı henüz etkin değil (bekleyen veritabanı güncellemesi payment_refund). Hiçbir kayıt yazılmadı.';
const refundError = (code: string, message: string) => {
  const field = refundErrorField(code);
  return new ActionError(message, code, field ? { [field]: [message] } : undefined);
};
/** İade fonksiyonlarının retleri; bilinmeyen hata assertNoDbError'a kalır */
function throwRefundError(error: { code?: string; message?: string } | null) {
  if (error?.code === 'PGRST202') throw new ActionError(REFUND_UNAVAILABLE, 'refund_unavailable');
  if (error?.code === '42501') throw new ForbiddenError(REFUND_FORBIDDEN);
  const code = error?.message ?? '';
  if (Object.hasOwn(REFUND_ERRORS, code)) throw refundError(code, REFUND_ERRORS[code as keyof typeof REFUND_ERRORS]);
}

/**
 * Konsol: havaleyle ödenmiş uzatmaya iade kaydı ekler. Para hareketi yapılmaz, abonelik dönemi değişmez. `refundId` formun ürettiği
 * kimliktir: aynı form iki kez gelirse ikinci iade yazılmaz. Toplamın ödemeyi aşmaması veritabanında, ofis kilidi altında denetlenir.
 */
export async function addRefund(eventId: string, refundId: string, input: RefundInput): Promise<ActionResult<null>> {
  return runAction(async () => {
    const session = await requireSuperAdmin();
    if (session.mfa.aal !== 'aal2') throw new ForbiddenError(REFUND_FORBIDDEN);
    if (!isUuid(eventId) || !isUuid(refundId)) throw new ActionError(REFUND_ERRORS.refund_not_transfer, 'refund_not_transfer');
    const p = parseRefund(input);
    if (!p.ok) throw refundError(p.code, p.error);
    const { error } = await session.supabase.rpc('platform_add_refund', {
      p_event: eventId,
      p_refund: refundId,
      p_amount: p.value.amount,
      p_refunded_on: p.value.refundedOn,
      ...(p.value.documentNo ? { p_document_no: p.value.documentNo } : {}),
    });
    throwRefundError(error);
    assertNoDbError(error);
    revalidatePath('/platform', 'layout');
    return null;
  }, 'İade kaydedildi. Abonelik dönemi değişmedi.');
}

/** Konsol: iade kaydına düzeltme ekler; `input` null ise iade geçersiz sayılır. Özgün kayıt değişmez. */
export async function correctRefund(refundId: string, expectedSeq: number, input: RefundInput | null, reason: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const session = await requireSuperAdmin();
    if (session.mfa.aal !== 'aal2') throw new ForbiddenError(REFUND_FORBIDDEN);
    if (!isUuid(refundId) || !Number.isSafeInteger(expectedSeq) || expectedSeq < 0) throw new ActionError(REFUND_ERRORS.refund_not_correctable, 'refund_not_correctable');
    const p = input === null ? null : parseRefund(input);
    if (p && !p.ok) throw refundError(p.code, p.error);
    const r = normalizeCorrectionReason(reason);
    if (!r.ok) throw refundError(r.code, r.error);
    const { error } = await session.supabase.rpc('platform_correct_refund', {
      p_refund: refundId,
      p_expected_seq: expectedSeq,
      p_voided: p === null,
      p_amount: p?.value.amount ?? null,
      p_refunded_on: p?.value.refundedOn ?? null,
      p_document_no: p?.value.documentNo ?? null,
      p_reason: r.value,
    });
    throwRefundError(error);
    assertNoDbError(error);
    revalidatePath('/platform', 'layout');
    return null;
  }, 'Düzeltme eklendi. Özgün kayıt değişmedi.');
}
