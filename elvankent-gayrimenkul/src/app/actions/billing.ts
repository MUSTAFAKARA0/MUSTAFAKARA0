'use server';

import { revalidatePath } from 'next/cache';
import { isUuid } from '@/lib/utils';
import { billingProfileSchema, resolveTaxNumber, type BillingProfileInput } from '@/modules/billing/billing-profile';
import { writeBillingProfile } from '@/modules/billing/billing-profile-write';
import { applyExtension } from '@/modules/billing/extension-apply';
import {
  EXTENSION_TYPE_REQUIRED,
  extensionEndFromDay,
  extensionError,
  extensionOutcome,
  extensionSuccessMessage,
  normalizeExtensionNote,
  parseExtensionType,
  type ExtensionTypeSaved,
} from '@/modules/billing/manual-extension';
import { ActionError, ForbiddenError, assertNoDbError, runAction, type ActionResult } from '@/platform/actions';
import { logSecurityEventStrict } from '@/platform/audit';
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
  extension_type_required: EXTENSION_TYPE_REQUIRED,
  invalid_note: 'Not en çok 500 karakter olabilir; görünmez denetim, yön denetim ya da görünmez biçim karakteri içeremez.',
  extension_not_applied: 'Uzatma uygulanmadı; hiçbir kayıt yazılmadı. Sayfayı yenileyip tekrar deneyin.',
};

/**
 * Konsol: elle dönem uzatma (havale / EFT). Yalnız süper yönetici ve aal2 oturum. Olay kimliğini VERİTABANI üretir;
 * olay platform_apply_payment_event üzerinden uygulanır (bekleyen migration PX). Gün İstanbul günü, o günün sonu kaydedilir.
 * Tür ("ücretsiz" / "havaleyle ödendi") zorunludur; nereye yazıldığı `typeSaved` ile döner (extension-apply.ts).
 */
export async function extendSubscription(
  orgId: string,
  day: string,
  type: string | null,
  note?: string | null,
): Promise<ActionResult<{ periodEnd: string; status: string | null; typeSaved: ExtensionTypeSaved }>> {
  const res = await runAction(async () => {
    const session = await requireSuperAdmin();
    if (session.mfa.aal !== 'aal2') throw new ForbiddenError(EXTEND_ERRORS.forbidden);
    if (!isUuid(orgId)) throw new ActionError('Organizasyon bulunamadı.', 'not_found');
    const extensionType = parseExtensionType(type);
    if (!extensionType) throw new ActionError(EXTENSION_TYPE_REQUIRED, 'extension_type_required', { extension_type: [EXTENSION_TYPE_REQUIRED] });
    const end = extensionEndFromDay(day);
    const invalid = extensionError(end, null);
    if (invalid || !end) throw new ActionError(invalid ?? 'Geçerli bir dönem sonu günü seçin.', 'invalid_period_end', { period_end: [invalid ?? ''] });
    const n = normalizeExtensionNote(note);
    if (!n.ok) throw new ActionError(n.error, 'invalid_note', { note: [n.error] });
    const { data, error, saved } = await applyExtension(
      session.supabase,
      (entry) => logSecurityEventStrict({ orgId, action: 'subscription.extension_type', actorId: session.user.id, targetType: 'subscription', metadata: entry }),
      { orgId, periodEnd: end.toISOString(), type: extensionType, note: n.value },
    );
    if (error?.code === 'PGRST202') throw new ActionError('Dönem uzatma henüz etkin değil (bekleyen migration PX).', 'extension_unavailable');
    const known = error?.message ? EXTEND_ERRORS[error.message] : undefined;
    if (known) throw new ActionError(known, error!.message);
    assertNoDbError(error);
    // İzin listesi: yalnız 'applied' başarıdır. Askıdaki ofis (ret denetime yazıldı, veri değişmedi) özel metinle; null /
    // bilinmeyen sonuç uygulanmamış sayılır. Önbellek tazeleme ve başarı yalnız 'applied' sonrası.
    const outcome = extensionOutcome(data);
    if (!outcome.ok) throw new ActionError(EXTEND_ERRORS[outcome.code], outcome.code);
    refreshPublicSite(orgId);
    revalidatePath('/platform', 'layout');
    return { periodEnd: outcome.periodEnd ?? end.toISOString(), status: outcome.status, typeSaved: saved ?? 'none' };
  }, 'Dönem uzatıldı.');
  // Uzatma sonrası gerçek durum: ileri tarihli başarısız ödeme varsa abonelik past_due kalabilir; kullanıcıya açıkça söylenir
  return res.ok ? { ...res, message: extensionSuccessMessage(res.data.status) } : res;
}
