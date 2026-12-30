import 'server-only';
import { cache } from 'react';
import { createServiceClient } from '@/lib/supabase/server';
import { parseSiteConfig, type FeatureOverrides, type SiteConfig, type SiteStatus } from '@/site-config/schema';
import { previewOrgId } from '@/site-config/preview-request';
import { applyBrandDraft, hasBrandDraft } from '@/site-config/brand';
import { getTenant, requireTenant, type Tenant } from '@/platform/tenant/tenant';
import { resolveStyle, type ResolvedStyle } from '@/theme-engine/themes';
import { isIndexable } from '@/lib/site-env';
import { readOrThrow } from '@/lib/supabase/read';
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
  if ((await previewOrgId()) !== orgId) return null;
  const service = createServiceClient();
  const { data } = service ? await readOrThrow('Site ayarları', service.from('site_configs').select('draft').eq('organization_id', orgId).maybeSingle()) : { data: null };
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

/**
 * Kiracı sitesi ROTALARI (paylaşım görseli /og, site simgesi, manifest) için kiracı: sayfalarla
 * aynı kural — taslak marka YALNIZCA imzalı önizleme çerezi bu kiracıya aitse bindirilir
 * (adres/sorgu parametresiyle taslak açılamaz). `preview` doğruysa yanıt önbelleğe alınmamalıdır.
 */
export async function siteTenantForRoute(rawKey: string): Promise<{ tenant: Tenant; preview: boolean } | null> {
  const base = await getTenant(rawKey);
  if (!base) return null;
  const draft = await loadPreviewDraft(base.id);
  if (!draft) return { tenant: base, preview: false };
  const brand = parseSiteConfig(draft).brand;
  return { tenant: hasBrandDraft(brand) ? { ...base, settings: applyBrandDraft(base.settings, brand) } : base, preview: true };
}

/** Önizleme yanıtları paylaşılan önbelleğe girmez; yayın yanıtının başlığı aynen kalır */
export function routeCacheControl(preview: boolean, published: string): string {
  return preview ? 'private, no-store' : published;
}

/**
 * Kiracı sitesi sayfaları için kiracı: yoksa / askıdaysa 404; KARAY önizlemesi açıksa
 * taslak marka üste bindirilir (yalnızca o tarayıcıda).
 */
export async function requireSiteTenant(rawKey: string): Promise<Tenant> {
  return withPreviewBrand(await requireTenant(rawKey));
}

export const getSiteView = cache(async (tenant: Tenant): Promise<SiteView> => {
  const draft = await loadPreviewDraft(tenant.id);
  const raw: unknown = draft ?? tenant.site.published;
  const preview = draft !== null;
  const config = parseSiteConfig(raw);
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
 * Site ziyaretçiye açık mı: yayında ya da imzalı önizleme bu kiracı için açık. "Çok yakında", bakım ve askıdaki sitede hayır.
 * Kapalı sitede ofisin içeriği hiç gönderilmez; karar her sayfanın, eylemin ve rotanın girişinde verilir.
 */
export async function isSiteOpen(tenant: Tenant): Promise<boolean> {
  const view = await getSiteView(tenant);
  return view.status === 'active' || view.preview;
}

/** Ziyaretçi formu ve sayacı yazabilir mi: site açık ve durumu gerçekten okunmuş (okuma hatasında yazılmaz, ziyaretçi telefona yönlenir) */
export async function acceptsVisitorWrites(tenant: Tenant): Promise<boolean> {
  const view = await getSiteView(tenant);
  return view.preview || (view.status === 'active' && !tenant.site.statusUnread);
}

/**
 * Kiracı sitesi SAYFALARININ girişi: kiracı yoksa / askıdaysa 404, site kapalıysa null (sayfa hiçbir şey okumaz ve yazmaz:
 * bileşen null, metadata {} döner). Düzen dışında requireSiteTenant kullanılmaz (tests/unit/kapali-site.test.mjs).
 */
export async function openSiteTenant(rawKey: string): Promise<Tenant | null> {
  const tenant = await requireSiteTenant(rawKey);
  return (await isSiteOpen(tenant)) ? tenant : null;
}

/**
 * Site düzeyinde dizine kapatma kararı (KT-12): düzenin meta verisiyle (buildSiteMetadata) aynı girdiler.
 * Kendi robots kararını veren sayfalar bunu pageRobots ile birleştirir.
 */
export const siteIsNoindex = cache(async (tenant: Tenant): Promise<boolean> => {
  const view = await getSiteView(tenant);
  return siteNoindex({ indexable: isIndexable(), active: view.status === 'active', preview: view.preview, seo: view.config.seo, ownAddress: tenant.siteAddress !== null });
});
