import type { Metadata } from 'next';
import type { Locale } from '@/i18n/cekirdek';
import { dildekiYol } from '@/i18n/yol';
import { brandingUrl } from '@/modules/media/variants';
import { dilBaglantilari, enYalnizIzlenir, type SayfaDili } from '@/modules/seo/diller';
import type { Tenant } from '@/platform/tenant/tenant';

export interface OgImageRef {
  url: string;
  width: number;
  height: number;
  alt: string;
}

/** Sayfanın dili: kiracı İngilizce sayfada `locale: 'en'` taşır (site-config/load) */
type Dilli = Partial<Pick<Tenant, 'locale'>>;
const dil = (tenant: Dilli): Locale => tenant.locale ?? 'tr';

function version(value: string | null | undefined): string {
  const time = value ? new Date(value).getTime() : 0;
  return Number.isFinite(time) ? time.toString(36) : '0';
}

/**
 * Sitenin paylaşım görseli: yönetim panelinden yüklenen görsel varsa o,
 * yoksa dinamik üretilen marka görseli (/og). Sürüm parametresi ayarlar
 * değiştiğinde önbelleği boşaltır.
 */
export function siteOgImage(tenant: Pick<Tenant, 'settings'> & Dilli, preview = false): OgImageRef {
  const custom = brandingUrl(tenant.settings.og_image_url);
  return {
    // Önizlemede ayrı adres: CDN'deki yayın görseli önizlemeye, önizleme görseli yayına karışmaz
    url: custom ?? `${dildekiYol(dil(tenant), '/og')}?v=${version(tenant.settings.updated_at)}${preview ? '&onizleme=1' : ''}`,
    width: 1200,
    height: 630,
    alt: tenant.settings.display_name,
  };
}

/** İlan paylaşım görseli: kapak fotoğrafı + başlık + fiyat (/ilan/{slug}/og) */
export function listingOgImage(p: { slug: string; title: string; updatedAt: string }, locale: Locale = 'tr'): OgImageRef {
  // i18n-disi: adres
  return { url: `${dildekiYol(locale, `/ilan/${p.slug}/og`)}?v=${version(p.updatedAt)}`, width: 1200, height: 630, alt: p.title };
}

/**
 * Paylaşım görselleri (og:image / twitter:image). Kiracının kendi adresi yoksa göreli görsel adresi (/og, /ilan/x/og)
 * metadataBase üzerinden BAŞKA bir müşterinin alan adına çözülürdü; bu durumda yalnız mutlak adresli görseller
 * (kiracının yüklediği depolama adresi) kalır, göreliler düşer. Hiç görsel kalmazsa undefined (etiket yazılmaz).
 * Adresli kiracıda liste aynen döner.
 */
export function shareImages<T extends { url: string }>(hasOwnAddress: boolean, images: T[]): T[] | undefined {
  const kept = hasOwnAddress ? images : images.filter((img) => /^https?:\/\//.test(img.url));
  return kept.length > 0 ? kept : undefined;
}

/**
 * Sayfanın kanonik adresi (`path` her dilde öneksiz yazılır; İngilizce sayfanın kanonik adresi kendi `/en` adresidir) ve dil karşılıkları.
 *
 * Kiracının kendi adresi yoksa (siteAddress=null) metadataBase varsayılan kiracınındır, yani BAŞKA bir müşterinin alan adıdır:
 * göreli kanonik adres ve og:url o alan adına çözülürdü. Bu durumda yazılmazlar (site zaten noindex'tir).
 *
 * İngilizcesi açık ofiste iki dilde de dizine açık sayfa hreflang alır (tr, en, x-default). Metni çevrilmemiş içeriğin İngilizce
 * sayfası `noindex, follow` alır (yinelenen içerik; ayrıntı: diller.ts). Site kapalıysa robots YAZILMAZ: düzenin
 * noindex, nofollow kararı geçer. Kendi robots kararı olan sayfa pageRobots'u bundan SONRA yayar.
 */
export function pageCanonical(tenant: SayfaDili, path: string, secenek?: { ceviriVar?: boolean; dizinDisi?: boolean }): Pick<Metadata, 'alternates' | 'robots'> {
  if (tenant.siteAddress === null) return {};
  const languages = dilBaglantilari(tenant, path, secenek);
  return {
    alternates: { canonical: dildekiYol(dil(tenant), path), ...(languages ? { languages } : {}) },
    ...(enYalnizIzlenir(tenant, path, secenek?.ceviriVar) ? { robots: { index: false, follow: true } } : {}),
  };
}

/** og:url için aynı kural: adressiz kiracıda undefined (anahtar yazılmaz) */
export function shareUrl(tenant: Pick<Tenant, 'siteAddress'> & Dilli, path: string): string | undefined {
  return tenant.siteAddress === null ? undefined : dildekiYol(dil(tenant), path);
}

/**
 * Sayfa düzeyinde paylaşım (Open Graph + Twitter) üst verisi. Sayfa openGraph vermezse düzendeki SİTE başlığı ve açıklaması
 * miras kalır; bu yardımcı sayfanın kendi başlığını, açıklamasını ve (kendi adresi varsa) og:url'sini yazar.
 * Görsel sitenin paylaşım görselidir (önizlemede önizleme görseli).
 */
export function pageShare(
  tenant: Pick<Tenant, 'settings' | 'siteAddress'> & Dilli,
  p: { title: string; description?: string; path: string },
  preview = false,
): Required<Pick<Metadata, 'openGraph' | 'twitter'>> {
  const images = shareImages(tenant.siteAddress !== null, [siteOgImage(tenant, preview)]);
  const url = shareUrl(tenant, p.path);
  return {
    openGraph: { type: 'website', ...baseOpenGraph(tenant), title: p.title, description: p.description, ...(url ? { url } : {}), images },
    twitter: { card: 'summary_large_image', title: p.title, description: p.description, images },
  };
}

/** Sayfa düzeyindeki openGraph nesnesi yerleşimdekini tamamen değiştirdiği için ortak alanlar */
export function baseOpenGraph(tenant: Pick<Tenant, 'settings'> & Dilli) {
  const siteName = tenant.settings.display_name;
  return dil(tenant) === 'en' ? { locale: 'en_GB', alternateLocale: 'tr_TR', siteName } : { locale: 'tr_TR', siteName };
}
