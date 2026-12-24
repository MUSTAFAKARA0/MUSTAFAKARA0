import type { Metadata } from 'next';
import { trCevirici, type T } from '@/i18n/cekirdek';
import { SEO } from '@/i18n/tr/site/seo';
import { brandingUrl } from '@/modules/media/variants';
import { siteListsSitemap, siteNoindex, type DizinGirdisi } from '@/modules/seo/dizin';
import { baseOpenGraph, shareImages, siteOgImage } from '@/modules/seo/og';
import type { SeoConfig } from '@/site-config/schema';
import type { OrgSettings } from '@/platform/tenant/tenant';

/**
 * SİTE GENELİ METADATA — tek, saf (veri → Metadata) üretici. Veritabanı, oturum veya istek
 * okumaz. Yayın ve önizleme AYNI fonksiyonu kullanır; fark yalnızca verilen verinin kaynağıdır:
 *
 *   yayın     → organization_settings (canlı) + site_configs.published.seo
 *   önizleme  → aynı ayarların üzerine taslak marka (withPreviewBrand) + site_configs.draft.seo
 *
 * Başlık / açıklama TEK kaynaktan gelir (seo bölümü); eski organization_settings.seo_* sütunları
 * P0.3 migration'ıyla seo bölümüne taşındı ve artık okunmaz. Sayfalar kanonik adresi göreli yazar;
 * metadataBase kiracının çözümlenmiş adresidir (alan adı / alt alan adı; sabit alan adı yok).
 */
type SeoT = T<typeof SEO.tr>;
const TR = trCevirici(SEO);

export interface SiteMetadataInput extends DizinGirdisi {
  settings: Pick<OrgSettings, 'display_name' | 'description' | 'service_area' | 'favicon_url' | 'og_image_url' | 'google_site_verification' | 'updated_at'>;
  seo: Pick<SeoConfig, 'title' | 'description' | 'robots'>;
  /** Kiracının kanonik kök adresi (tenant.baseUrl) */
  baseUrl: string;
  /** Ortam düzeyindeki yedek doğrulama kodu */
  envVerification?: string | null;
  /** Sayfa dilinin çeviricisi; verilmezse Türkçe. İngilizcede ofisin Türkçe yazdığı başlık ve açıklama kullanılmaz */
  t?: SeoT;
}

export function siteTitle(i: Pick<SiteMetadataInput, 'settings' | 'seo' | 't'>): string {
  const t = i.t ?? TR;
  return (t.locale === 'tr' ? i.seo.title : null) ?? t('siteBaslik', { ad: i.settings.display_name });
}

export function siteDescription(i: Pick<SiteMetadataInput, 'settings' | 'seo' | 't'>): string {
  const s = i.settings;
  const t = i.t ?? TR;
  const ozel = t.locale === 'tr' ? (i.seo.description ?? s.description) : null;
  return ozel ?? (s.service_area ? t('siteAciklamaBolge', { ad: s.display_name, bolge: s.service_area }) : t('siteAciklama', { ad: s.display_name }));
}

export { siteListsSitemap, siteNoindex };

export interface PageRobots {
  index: boolean;
  follow?: boolean;
  nocache?: boolean;
}

/**
 * Sayfa düzeyindeki robots kararı site düzeyindeki kapatmayla birleştirilir (KT-12). Site kapalıysa
 * (önizleme, demo / önizleme ortamı, bakım, ofisin "dizine ekleme" ayarı) sayfa her zaman
 * noindex, nofollow alır: bu, demo ortamındaki X-Robots-Tag başlığıyla aynı karardır. Site açıksa
 * sayfanın kendi kararı (ör. süzgeçli liste noindex, follow) geçer; ikisi de yoksa anahtar hiç
 * yazılmaz. `robots: undefined` YAZILMAZ: Next'te bu, düzendeki kararı siler.
 */
export function pageRobots(siteClosed: boolean, page?: PageRobots | null): Pick<Metadata, 'robots'> {
  if (siteClosed) return { robots: { index: false, follow: false, ...(page?.nocache ? { nocache: true } : {}) } };
  return page ? { robots: page } : {};
}

export function buildSiteMetadata(i: SiteMetadataInput): Metadata {
  const s = i.settings;
  const name = s.display_name;
  const title = siteTitle(i);
  const description = siteDescription(i);
  const hasOwnAddress = i.ownAddress !== false;
  const images = shareImages(hasOwnAddress, [siteOgImage({ settings: s as never, locale: i.t?.locale }, i.preview)]);
  const favicon = brandingUrl(s.favicon_url);
  const verification = s.google_site_verification ?? i.envVerification ?? undefined;
  return {
    metadataBase: new URL(i.baseUrl),
    title: { default: title, template: `%s | ${name}` },
    description,
    applicationName: name,
    // Kanonik adres ve og:url sayfa düzeyindedir (düzende verilirse alt sayfalara yanlış miras kalır)
    openGraph: { type: 'website', ...baseOpenGraph({ settings: s as never, locale: i.t?.locale }), title, description, images },
    twitter: { card: 'summary_large_image', title, description, images },
    // Göreli manifest / otomatik simge adresleri metadataBase ile başka müşterinin alan adına çözülürdü: adressizde yazılmaz
    ...(hasOwnAddress ? { manifest: '/manifest.webmanifest' } : {}),
    ...(siteNoindex(i) ? { robots: { index: false, follow: false } } : {}),
    // Ofisin yüklediği simge; yoksa ofis adından ve renginden üretilen otomatik simge (i18n-disi: adres)
    ...(favicon ? { icons: { icon: favicon, apple: favicon } } : hasOwnAddress ? { icons: { icon: { url: '/site-icon', type: 'image/svg+xml' }, apple: '/site-icon/apple' } } : {}),
    ...(verification && !i.preview ? { verification: { google: verification } } : {}),
  };
}
