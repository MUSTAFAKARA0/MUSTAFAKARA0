'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { z } from 'zod';
import { bulkPropertyAction } from '@/app/actions/admin-properties';
import type { T } from '@/i18n/cekirdek';
import { DOGRULAMA } from '@/i18n/tr/ortak/dogrulama';
import { AYAR_ISLEM } from '@/i18n/tr/panel/ayar-islem';
import { SITE_ISLEM } from '@/i18n/tr/panel/site-islem';
import { cacheTags } from '@/lib/cache-tags';
import { createServiceClient } from '@/lib/supabase/server';
import { zodHatasi } from '@/lib/zod-tr';
import { belgeSemasi, sirketSemasi, siteMetniSemasi, type CompanySettingsInput, type LicenseInput, type SiteSettingsInput } from '@/modules/content/settings-schema';
import { BRANDING_KINDS, BRANDING_PERMISSION, type BrandingKind } from '@/modules/media/branding';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { E_POSTA } from '@/i18n/tr/ortak/e-posta';
import { ofisAlicilari } from '@/modules/notifications/alici-dili';
import { isEmailConfigured, sendEmail } from '@/modules/notifications/email';
import { leadNotificationRecipients } from '@/modules/notifications/lead';
import { ActionError, assertNoDbError, runAction, type ActionResult } from '@/platform/actions';
import { panelCevirici, panelT } from '@/platform/auth/panel-dili';
import { requirePermission } from '@/platform/auth/session';
import type { BrandDraft } from '@/site-config/schema';
import { removeBrandingDraft } from '@/site-editor/branding';
import { refreshPublicSite } from '@/site-editor/cache';
import { assertBrandColorsUnlocked } from '@/site-editor/design-lock';
import { saveBrandFields } from '@/site-editor/service';

/**
 * Marka görselini TASLAKTA kaldırır (P0.2/P0.3: tüm türler; canlı site yayına kadar görseli
 * göstermeye devam eder; dosya silinmez çünkü sürüm geçmişi ona başvurabilir). Yetki türe göre.
 */
export async function removeBrandingImage(kind: BrandingKind): Promise<ActionResult<null>> {
  const t = await panelT(SITE_ISLEM);
  return runAction(async () => {
    if (!BRANDING_KINDS.includes(kind)) throw new ActionError(t('gorselTuru'));
    const ctx = await requirePermission(BRANDING_PERMISSION[kind]);
    await removeBrandingDraft(ctx.supabase, ctx.org.id, kind);
    revalidatePath('/admin', 'layout');
    return null;
  }, t('gorselKaldirildi', { ad: BRANDING_KINDS.includes(kind) ? t(`gorsel.${kind}`) : t('gorsel') }));
}

// -----------------------------------------------------------------------------
// Şirket ayarları (white-label): marka, iletişim, adres, saatler, sosyal medya
// -----------------------------------------------------------------------------
/**
 * Şirket ayarları (marka, iletişim, adres, konum, saatler, sosyal medya) — P0.2: TASLAĞA yazılır.
 * Ortak çekirdek saveBrandFields (KARAY ve /admin/site ile aynı); canlı site "Yayınla" ile değişir,
 * önizlemede hemen görünür, sürüm geçmişinden geri alınabilir. Organizasyon oturumdan gelir.
 */
export async function saveCompanySettings(raw: CompanySettingsInput, expected?: string | null): Promise<ActionResult<null>> {
  const cevir = await panelCevirici();
  return runAction(async () => {
    const ctx = await requirePermission('settings.manage');
    const input = sirketSemasi(cevir).parse(raw, { error: zodHatasi(cevir(DOGRULAMA)) });
    await assertBrandColorsUnlocked(ctx, input);
    const values: BrandDraft = {
      display_name: input.display_name,
      legal_name: input.legal_name ?? null,
      tagline: input.tagline ?? null,
      description: input.description ?? null,
      service_area: input.service_area ?? null,
      primary_color: input.primary_color,
      accent_color: input.accent_color,
      phone: input.phone ?? null,
      whatsapp: input.whatsapp ?? null,
      email: input.email ?? null,
      address_line: input.address_line ?? null,
      address_district: input.address_district ?? null,
      address_city: input.address_city ?? null,
      postal_code: input.postal_code ?? null,
      office_latitude: input.office_latitude,
      office_longitude: input.office_longitude,
      opening_hours: input.opening_hours,
      working_hours_note: input.working_hours_note ?? null,
      instagram_url: input.instagram_url ?? null,
      facebook_url: input.facebook_url ?? null,
      x_url: input.x_url ?? null,
      youtube_url: input.youtube_url ?? null,
      linkedin_url: input.linkedin_url ?? null,
      tiktok_url: input.tiktok_url ?? null,
    };
    await saveBrandFields(ctx.supabase, ctx.org.id, values, expected);
    revalidatePath('/admin', 'layout');
    return null;
  }, cevir(SITE_ISLEM)('taslagaKaydedildi'));
}

// -----------------------------------------------------------------------------
// Site ayarları: ana sayfa metinleri ve ilan varsayılanları
// -----------------------------------------------------------------------------
/**
 * Ana sayfa metinleri TASLAĞA (P0.2; ziyaretçinin gördüğü içerik), ilan konum gösterimi varsayılanı
 * ise ilan davranışı ayarıdır ve anında kaydedilir (site içeriği değil, ilan verisi politikası).
 */
export async function saveSiteSettings(raw: SiteSettingsInput, expected?: string | null): Promise<ActionResult<null>> {
  return runAction(async () => {
    const ctx = await requirePermission('settings.manage');
    const cevir = await panelCevirici();
    const input = siteMetniSemasi(cevir).parse(raw, { error: zodHatasi(cevir(DOGRULAMA)) });
    await saveBrandFields(ctx.supabase, ctx.org.id, { hero_title: input.hero_title ?? null, hero_subtitle: input.hero_subtitle ?? null }, expected);
    const { data, error } = await ctx.supabase
      .from('organization_settings')
      .update({ default_location_precision: input.default_location_precision })
      .eq('organization_id', ctx.org.id)
      .select('organization_id');
    assertNoDbError(error);
    if (!data?.length) throw new ActionError((_, cevir) => cevir(AYAR_ISLEM)('ayarYok'));
    updateTag(cacheTags.org(ctx.org.id));
    revalidatePath('/admin', 'layout');
    return null;
  }, (_, cevir) => cevir(AYAR_ISLEM)('siteKaydedildi'));
}

/**
 * DEMO olarak işaretli örnek ilanları çöp kutusuna taşır (geri alınabilir;
 * kalıcı silme İlanlar › Çöp kutusu üzerinden yapılır).
 */
export async function trashDemoListings(): Promise<ActionResult<{ done: number }>> {
  return runAction(async () => {
    const ctx = await requirePermission('properties.delete');
    const { data, error } = await ctx.supabase
      .from('properties')
      .select('id')
      .eq('organization_id', ctx.org.id)
      .eq('is_demo', true)
      .is('deleted_at', null)
      .limit(100);
    assertNoDbError(error);
    const ids = (data ?? []).map((r) => r.id);
    if (!ids.length) return { done: 0 };
    const res = await bulkPropertyAction(ids, 'delete');
    if (!res.ok) throw new ActionError(res.error, res.code);
    if (res.data.failed.length) throw new ActionError((_, cevir) => cevir(AYAR_ISLEM)('demoKismen', { tasinan: res.data.done, n: res.data.failed.length }));
    return { done: res.data.done };
  }, (_, cevir) => cevir(AYAR_ISLEM)('demoTasindi'));
}


// -----------------------------------------------------------------------------
// Talep bildirimleri: alıcılar, açma/kapama ve test e-postası
// -----------------------------------------------------------------------------
const bildirimSemasi = (t: T<typeof AYAR_ISLEM.tr>) => z.object({
  notify_new_lead: z.boolean(),
  emails: z
    .array(z.string().trim().toLowerCase().max(160))
    .max(5, { error: t('adresSiniri') })
    .transform((list) => [...new Set(list.filter(Boolean))])
    .refine((list) => list.every((e) => z.email().safeParse(e).success), { error: t('adresGecersiz') }),
});

export type NotificationSettingsInput = z.input<ReturnType<typeof bildirimSemasi>>;

export async function saveNotificationSettings(raw: NotificationSettingsInput): Promise<ActionResult<null>> {
  return runAction(async () => {
    const ctx = await requirePermission('settings.manage');
    const input = bildirimSemasi(await panelT(AYAR_ISLEM)).parse(raw);
    const { error } = await ctx.supabase.from('organization_notification_settings').upsert(
      {
        organization_id: ctx.org.id,
        notify_new_lead: input.notify_new_lead,
        emails: input.emails,
        updated_by: ctx.user.id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'organization_id' },
    );
    assertNoDbError(error);
    return null;
  }, (_, cevir) => cevir(AYAR_ISLEM)('bildirimKaydedildi'));
}

/** Ayarlanan alıcılara test e-postası gönderir (dakikada en fazla 1). */
export async function sendTestNotification(): Promise<ActionResult<null>> {
  return runAction(async () => {
    const ctx = await requirePermission('settings.manage');
    const db = createServiceClient();
    if (!db) throw new ActionError((_, cevir) => cevir(AYAR_ISLEM)('yapilandirmaEksik'));
    const since = new Date(Date.now() - 60_000).toISOString();
    const { count } = await db
      .from('notification_deliveries')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', ctx.org.id)
      .eq('event', 'test')
      .gte('created_at', since);
    if ((count ?? 0) > 0) throw new ActionError((_, cevir) => cevir(AYAR_ISLEM)('testSiniri'));

    const { emails } = await leadNotificationRecipients(ctx.org.id);
    if (emails.length === 0) throw new ActionError((_, cevir) => cevir(AYAR_ISLEM)('adresYok'));
    if (!isEmailConfigured()) throw new ActionError((_, cevir) => cevir(AYAR_ISLEM)('epostaKapali'));

    // Gövde ALICININ kayıtlı dilindedir (işlemi yapanın panel dili değil); dil başına bir gönderim ve bir kayıt
    let gitti = true;
    for (const { dil, adresler } of await ofisAlicilari(db, ctx.org.id, emails)) {
      const t = ceviriciSunucu(E_POSTA, dil);
      const result = await sendEmail({
        to: adresler,
        subject: t('test.konu', { ofis: ctx.org.name }),
        text: `${t('test.govde')}\n\n— ${ctx.org.name}`,
        html: `<p style="font-family:Arial,sans-serif;font-size:14px">${t('test.govde')}</p><p style="font-family:Arial,sans-serif;font-size:12px;color:#666">${ctx.org.name.replace(/[<>&]/g, '')}</p>`,
      });
      await db.from('notification_deliveries').insert({
        organization_id: ctx.org.id,
        channel: 'email',
        event: 'test',
        recipients: adresler,
        status: result.ok ? 'sent' : result.skipped ? 'skipped' : 'failed',
        provider: result.provider,
        provider_message_id: result.ok ? result.id : null,
        error: result.ok ? null : result.error.slice(0, 300),
      });
      if (!result.ok) gitti = false;
    }
    if (!gitti) throw new ActionError((_, cevir) => cevir(AYAR_ISLEM)('testGitmedi'));
    return null;
  }, (_, cevir) => cevir(AYAR_ISLEM)('testGitti'));
}

/**
 * P0-8 · Yetki belgesi numarası. Yasal bilgi olduğu için taslak/yayın akışına girmez: doğrudan kaydedilir ve sitede hemen
 * görünür (organization_settings_guard bu sütunu yalnız settings.manage ile serbest bırakır; organizasyon oturumdan gelir).
 * Sütun canlıda henüz yoksa (bekleyen migration G) panel kartı gösterilmez; yine de çağrılırsa anlaşılır hata döner.
 */
export async function saveLicenseNumber(raw: LicenseInput): Promise<ActionResult<null>> {
  const cevir = await panelCevirici();
  const t = cevir(SITE_ISLEM);
  return runAction(async () => {
    const ctx = await requirePermission('settings.manage');
    const input = belgeSemasi(cevir).parse(raw, { error: zodHatasi(cevir(DOGRULAMA)) });
    const { data, error } = await ctx.supabase
      .from('organization_settings')
      .update({ license_no: input.license_no })
      .eq('organization_id', ctx.org.id)
      .select('organization_id');
    if (error?.code === 'PGRST204' || error?.code === '42703') {
      throw new ActionError(t('belgeAlaniYok'), 'license_unavailable');
    }
    assertNoDbError(error);
    if (!data?.length) throw new ActionError(t('ofisAyariYok'));
    refreshPublicSite(ctx.org.id);
    revalidatePath('/admin', 'layout');
    return null;
  }, t('belgeKaydedildi'));
}
