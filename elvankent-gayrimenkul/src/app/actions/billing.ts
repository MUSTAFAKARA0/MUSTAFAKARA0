'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { iletiHaritasi } from '@/i18n/cekirdek';
import { ABONELIK_KURALI } from '@/i18n/tr/konsol/abonelik-kurali';
import { DOGRULAMA } from '@/i18n/tr/ortak/dogrulama';
import { FATURA_BILGISI } from '@/i18n/tr/panel/fatura-bilgisi';
import { cacheTags } from '@/lib/cache-tags';
import { isUuid } from '@/lib/utils';
import { zodHatasi } from '@/lib/zod-tr';
import { faturaSemasi, resolveTaxNumber, type BillingProfileInput } from '@/modules/billing/billing-profile';
import { writeBillingProfile } from '@/modules/billing/billing-profile-write';
import { extensionEndFromDay, extensionError, extensionOutcome, extensionSuccessMessage, normalizeExtensionNote } from '@/modules/billing/manual-extension';
import { ActionError, ForbiddenError, assertNoDbError, istekCevirici, runAction, type ActionResult, type Ileti } from '@/platform/actions';
import { requirePermission, requireSuperAdmin } from '@/platform/auth/session';

/**
 * P6-2 · Ödeme / abonelik eylemleri. Gerçek tahsilat YOKTUR; çevrimiçi ödeme kilidi (accept_online_payments) buradan
 * değiştirilemez. Güvenlik kararı veritabanındadır (RLS ve fonksiyon içi denetim); buradaki denetimler erken reddeder.
 */

const missingRelation = (error: { code?: string } | null | undefined) => ['PGRST205', 'PGRST202', '42P01', '42883'].includes(error?.code ?? '');

/** Ofis fatura bilgisi (yalnız billing.manage — ofis sahibi). Kurum kimliği oturumdan gelir; girdide yoktur. */
export async function saveBillingProfile(raw: BillingProfileInput): Promise<ActionResult<null>> {
  return runAction(async () => {
    const ctx = await requirePermission('billing.manage');
    const cevir = await istekCevirici();
    const t = cevir(FATURA_BILGISI);
    const input = faturaSemasi(t).parse(raw, { error: zodHatasi(cevir(DOGRULAMA)) });
    const existing = await ctx.supabase.from('org_billing_profiles').select('tax_kind, tax_number').eq('organization_id', ctx.org.id).maybeSingle();
    if (missingRelation(existing.error)) throw new ActionError((_, cevir) => cevir(FATURA_BILGISI)('etkinDegil'), 'billing_unavailable');
    assertNoDbError(existing.error);
    const taxNumber = resolveTaxNumber(input, existing.data);
    if (!taxNumber) {
      throw new ActionError(t('alanlariKontrol'), 'validation', { tax_number: [t('zorunlu', { alan: t(`turKisa.${input.tax_kind}`) })] });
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
  }, (_, cevir) => cevir(FATURA_BILGISI)('faturaKaydedildi'));
}

/** Fatura bilgisini siler (KVKK: veri sahibinin talebi). Yalnız billing.manage. */
export async function deleteBillingProfile(): Promise<ActionResult<null>> {
  return runAction(async () => {
    const ctx = await requirePermission('billing.manage');
    const { error } = await ctx.supabase.from('org_billing_profiles').delete().eq('organization_id', ctx.org.id);
    if (missingRelation(error)) throw new ActionError((_, cevir) => cevir(FATURA_BILGISI)('etkinDegil'), 'billing_unavailable');
    assertNoDbError(error);
    revalidatePath('/admin/abonelik');
    return null;
  }, (_, cevir) => cevir(FATURA_BILGISI)('faturaSilindi'));
}

const EXTEND_ERRORS: Partial<Record<string, Ileti>> & { forbidden: Ileti } = iletiHaritasi(ABONELIK_KURALI, 'uzat');

/**
 * Konsol: elle dönem uzatma (havale / EFT). Yalnız süper yönetici ve aal2 oturum. Olay kimliğini VERİTABANI üretir;
 * olay platform_apply_payment_event üzerinden uygulanır (bekleyen migration PX). Gün İstanbul günü, o günün sonu kaydedilir.
 */
export async function extendSubscription(orgId: string, day: string, note?: string | null): Promise<ActionResult<{ periodEnd: string; status: string | null }>> {
  const res = await runAction(async () => {
    const session = await requireSuperAdmin();
    if (session.mfa.aal !== 'aal2') throw new ForbiddenError(EXTEND_ERRORS.forbidden);
    if (!isUuid(orgId)) throw new ActionError((_, cevir) => cevir(ABONELIK_KURALI)('ofisYok'), 'not_found');
    const end = extensionEndFromDay(day);
    const t = (await istekCevirici())(ABONELIK_KURALI);
    const invalid = extensionError(end, null, undefined, t);
    if (invalid || !end) throw new ActionError(invalid ?? t('donem.sec'), 'invalid_period_end', { period_end: [invalid ?? ''] });
    const n = normalizeExtensionNote(note, t);
    if (!n.ok) throw new ActionError(n.error, 'invalid_note', { note: [n.error] });
    const { data, error } = await session.supabase.rpc('platform_extend_subscription', {
      p_org: orgId,
      p_period_end: end.toISOString(),
      ...(n.value ? { p_note: n.value } : {}),
    });
    if (error?.code === 'PGRST202') throw new ActionError(t('uzatKapali'), 'extension_unavailable');
    const known = error?.message ? EXTEND_ERRORS[error.message] : undefined;
    if (known) throw new ActionError(known, error!.message);
    assertNoDbError(error);
    // İzin listesi: yalnız 'applied' başarıdır. Askıdaki ofis (ret denetime yazıldı, veri değişmedi) özel metinle; null /
    // bilinmeyen sonuç uygulanmamış sayılır. Önbellek tazeleme ve başarı yalnız 'applied' sonrası.
    const outcome = extensionOutcome(data);
    if (!outcome.ok) throw new ActionError(EXTEND_ERRORS[outcome.code]!, outcome.code);
    updateTag(cacheTags.tenants);
    updateTag(cacheTags.org(orgId));
    revalidatePath('/platform', 'layout');
    return { periodEnd: outcome.periodEnd ?? end.toISOString(), status: outcome.status };
  }, (_, cevir) => cevir(ABONELIK_KURALI)('uzatildi'));
  // Uzatma sonrası gerçek durum: ileri tarihli başarısız ödeme varsa abonelik past_due kalabilir; kullanıcıya açıkça söylenir
  return res.ok ? { ...res, message: extensionSuccessMessage(res.data.status, (await istekCevirici())(ABONELIK_KURALI)) } : res;
}
