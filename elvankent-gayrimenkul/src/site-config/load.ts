import 'server-only';
import { cache } from 'react';
import { cookies, draftMode } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Locale } from '@/i18n/cekirdek';
import { ceviriciSunucu, setLocale } from '@/i18n/sunucu';
import { createServiceClient } from '@/lib/supabase/server';
import { parseSiteConfig, type FeatureOverrides, type SiteConfig, type SiteStatus } from '@/site-config/schema';
import { PREVIEW_COOKIE, verifyPreviewToken } from '@/site-config/preview';
import { applyBrandDraft, hasBrandDraft } from '@/site-config/brand';
import { ingilizceAyarlar, ingilizceSite } from '@/site-config/ingilizce';
import { dilAnahtari } from '@/platform/tenant/dil-anahtari';
import { getTenant, type Tenant } from '@/platform/tenant/tenant';
import { resolveStyle, type ResolvedStyle } from '@/theme-engine/themes';
import { MENU } from '@/i18n/tr/site/menu';
import { isIndexable } from '@/lib/site-env';
import { findRedirect } from '@/modules/properties/queries';
import { followRedirect } from '@/modules/seo/redirects';
import { siteNoindex } from '@/modules/seo/site-metadata';

/** Kiracı sitesinin o istekteki görünümü */
export interface SiteView {
  config: SiteConfig;
  status: SiteStatus;
  maintenanceMessage: string | null;
  features: SiteFeatures;
  /** Theme Engine'in çözdüğü bileşen biçimleri (header, hero, kart, düğme, footer): Site Engine bunları yalnızca okur */
  style: ResolvedStyle;
  /** Taslak önizleniyor mu (yalnızca geçerli önizleme belirteciyle) */
  preview: boolean;
}

export interface SiteFeatures {
  blog: boolean;
  valuation: boolean;
  whatsapp: boolean;
  favorites: boolean;
  advancedSeo: boolean;
  darkMode: boolean;
}

function siteFeatures(o: FeatureOverrides): SiteFeatures {
  return {
    blog: o.blog ?? true,
    valuation: o.valuation ?? true,
    whatsapp: o.whatsapp ?? true,
    favorites: o.favorites ?? true,
    advancedSeo: o.advanced_seo ?? true,
    darkMode: o.dark_mode ?? false,
  };
}

/** Yalnızca yayındaki sürüm (önizleme çerezine bakmaz): site haritası gibi çıktılar için */
export function publishedSiteView(tenant: Tenant): SiteView {
  const config = parseSiteConfig(tenant.site.published);
  return {
    config,
    style: resolveStyle(config),
    status: tenant.site.status,
    maintenanceMessage: tenant.site.maintenanceMessage,
    features: siteFeatures(tenant.site.overrides),
    preview: false,
  };
}

/**
 * Yayındaki yapılandırma kiracı yüklemesiyle AYNI önbellekli çağrıda gelir (ek sorgu yok).
 * Önizleme: Next draft mode açık VE önizleme çerezi bu kiracıya ait geçerli bir belirteçse
 * taslak okunur (sunucu istemcisiyle, önbelleksiz). Taslak başka hiçbir durumda okunmaz.
 */
/** Önizleme açıksa bu kiracının taslağı (istek başına bir kez; kiracı kimliğine göre tekilleştirilir) */
const loadPreviewDraft = cache(async (orgId: string): Promise<unknown | null> => {
  let enabled = false;
  try {
    enabled = (await draftMode()).isEnabled;
  } catch {
    return null; // istek bağlamı yok (derleme)
  }
  if (!enabled) return null;
  const token = (await cookies()).get(PREVIEW_COOKIE)?.value;
  if (verifyPreviewToken(token) !== orgId) return null;
  const service = createServiceClient();
  const { data } = service ? await service.from('site_configs').select('draft').eq('organization_id', orgId).maybeSingle() : { data: null };
  return data ? data.draft : null;
});

/**
 * Önizlemede taslaktaki marka değişiklikleri (logo, ad, iletişim, renk) kiracı ayarlarının
 * üzerine bindirilir; önizleme yoksa kiracı aynen döner (ek sorgu yok).
 */
export async function withPreviewBrand(tenant: Tenant): Promise<Tenant> {
  const draft = await loadPreviewDraft(tenant.id);
  if (!draft) return tenant;
  const brand = parseSiteConfig(draft).brand;
  if (!hasBrandDraft(brand)) return tenant;
  return { ...tenant, settings: applyBrandDraft(tenant.settings, brand) };
}

/** İngilizce site açık mı: yayındaki ayar; geçerli önizleme çerezi varsa taslaktaki ayar */
async function ingilizceAcik(tenant: Tenant): Promise<boolean> {
  return parseSiteConfig((await loadPreviewDraft(tenant.id)) ?? tenant.site.published).header.languages.includes('en');
}

/** Rota (route handler) için yayındaki kiracı, dili çözülmüş; yoksa ya da İngilizcesi kapalı ofiste /en istendiyse null → 404 */
export async function publicTenantForRoute(rawKey: string): Promise<Tenant | null> {
  const { key, locale } = dilAnahtari(rawKey);
  const tenant = await getTenant(key);
  if (!tenant || locale === 'tr') return tenant;
  return (await ingilizceAcik(tenant)) ? { ...tenant, settings: ingilizceAyarlar(tenant.settings), locale } : null;
}

/**
 * Kiracı sitesi ROTALARI (paylaşım görseli /og, site simgesi, manifest) için kiracı: sayfalarla
 * aynı kural — taslak marka YALNIZCA imzalı önizleme çerezi bu kiracıya aitse bindirilir
 * (adres/sorgu parametresiyle taslak açılamaz). `preview` doğruysa yanıt önbelleğe alınmamalıdır.
 */
export async function siteTenantForRoute(rawKey: string): Promise<{ tenant: Tenant; preview: boolean } | null> {
  const base = await publicTenantForRoute(rawKey);
  if (!base) return null;
  const draft = await loadPreviewDraft(base.id);
  if (!draft) return { tenant: base, preview: false };
  const brand = parseSiteConfig(draft).brand;
  if (!hasBrandDraft(brand)) return { tenant: base, preview: true };
  const settings = applyBrandDraft(base.settings, brand);
  return { tenant: { ...base, settings: base.locale === 'en' ? ingilizceAyarlar(settings) : settings }, preview: true };
}

/** Önizleme yanıtları paylaşılan önbelleğe girmez; yayın yanıtının başlığı aynen kalır */
export function routeCacheControl(preview: boolean, published: string): string {
  return preview ? 'private, no-store' : published;
}

/** İstek başına: bu adreste kiracı yok (kök 404, markalı 404'ten ayrılır) */
const istekDurumu = cache((): { bilinmeyen: boolean } => ({ bilinmeyen: false }));
export const kiraciBilinmiyor = (): boolean => istekDurumu().bilinmeyen;

/**
 * İç rota parçasından (`{kiracı}` ya da `en~{kiracı}`) kiracı ve dil. ATMAZ: kök düzen bunu kullanır (kök düzende
 * notFound() çerçevesiz kalırdı); sayfalar requireSiteTenant ile 404 verir. İstek dilini burada, tek yerde yazar.
 * `kapali`: /en istendi ama ofisin İngilizcesi kapalı → çerçeve Türkçe çizilir, sayfa 404'tür.
 */
export const cozSiteTenant = cache(async (rawKey: string): Promise<{ tenant: Tenant | null; kapali: boolean; locale: Locale }> => {
  const { key, locale } = dilAnahtari(decodeURIComponent(rawKey));
  const base = await getTenant(key);
  if (!base) {
    istekDurumu().bilinmeyen = true;
    return { tenant: null, kapali: false, locale: 'tr' };
  }
  const tenant = await withPreviewBrand(base);
  if (locale === 'tr') return { tenant, kapali: false, locale };
  if (!(await ingilizceAcik(base))) return { tenant, kapali: true, locale: 'tr' };
  setLocale(locale);
  return { tenant: { ...tenant, settings: ingilizceAyarlar(tenant.settings), locale, ...((await loadPreviewDraft(base.id)) ? { onizleme: true } : {}) }, kapali: false, locale };
});

/**
 * Kiracı sitesi sayfaları için kiracı: yoksa / askıdaysa 404; KARAY önizlemesi açıksa
 * taslak marka üste bindirilir (yalnızca o tarayıcıda). İngilizcesi kapalı ofiste /en de 404'tür.
 * `yol`: sayfanın öneksiz yolu; yalnız kapalı ofiste eski /en/… yönlendirme kaydını aramak için.
 */
export async function requireSiteTenant(rawKey: string, yol?: string): Promise<Tenant> {
  const { tenant, kapali } = await cozSiteTenant(rawKey);
  if (tenant && kapali && yol !== undefined) {
    // Eski siteden kalma /en/… yönlendirmesi, İngilizce kapalıyken bugünkü gibi çalışır (404'ten önce)
    const target = await findRedirect(tenant.id, `/en${yol === '/' ? '' : yol}`);
    if (target) followRedirect(target);
  }
  if (!tenant || kapali) notFound();
  return tenant;
}

export const getSiteView = cache(async (tenant: Tenant): Promise<SiteView> => {
  const draft = await loadPreviewDraft(tenant.id);
  const raw: unknown = draft ?? tenant.site.published;
  const preview = draft !== null;
  const belge = parseSiteConfig(raw);
  const config = tenant.locale === 'en' ? ingilizceSite(belge, ceviriciSunucu(MENU, 'en')) : belge;
  return {
    config,
    style: resolveStyle(config),
    status: tenant.site.status,
    maintenanceMessage: tenant.site.maintenanceMessage,
    features: siteFeatures(tenant.site.overrides),
    preview,
  };
});

/**
 * Site düzeyinde dizine kapatma kararı (KT-12): düzenin meta verisiyle (buildSiteMetadata) aynı girdiler.
 * Kendi robots kararını veren sayfalar bunu pageRobots ile birleştirir.
 */
export const siteIsNoindex = cache(async (tenant: Tenant): Promise<boolean> => {
  const view = await getSiteView(tenant);
  return siteNoindex({ indexable: isIndexable(), active: view.status === 'active', preview: view.preview, seo: view.config.seo, ownAddress: tenant.siteAddress !== null });
});
