import type { Metadata } from 'next';
import { brandingUrl } from '@/modules/media/variants';
import type { Tenant } from '@/platform/tenant/tenant';

export interface OgImageRef {
  url: string;
  width: number;
  height: number;
  alt: string;
}

function version(value: string | null | undefined): string {
  const time = value ? new Date(value).getTime() : 0;
  return Number.isFinite(time) ? time.toString(36) : '0';
}

/**
 * Sitenin paylaşım görseli: yönetim panelinden yüklenen görsel varsa o,
 * yoksa dinamik üretilen marka görseli (/og). Sürüm parametresi ayarlar
 * değiştiğinde önbelleği boşaltır.
 */
export function siteOgImage(tenant: Pick<Tenant, 'settings'>, preview = false): OgImageRef {
  const custom = brandingUrl(tenant.settings.og_image_url);
  return {
    // Önizlemede ayrı adres: CDN'deki yayın görseli önizlemeye, önizleme görseli yayına karışmaz
    url: custom ?? `/og?v=${version(tenant.settings.updated_at)}${preview ? '&onizleme=1' : ''}`,
    width: 1200,
    height: 630,
    alt: tenant.settings.display_name,
  };
}

/** İlan paylaşım görseli: kapak fotoğrafı + başlık + fiyat (/ilan/{slug}/og) */
export function listingOgImage(p: { slug: string; title: string; updatedAt: string }): OgImageRef {
  // i18n-disi: adres
  return { url: `/ilan/${p.slug}/og?v=${version(p.updatedAt)}`, width: 1200, height: 630, alt: p.title };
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
 * Kiracının kendi adresi yoksa (siteAddress=null) metadataBase varsayılan kiracınındır, yani BAŞKA bir müşterinin alan adıdır:
 * göreli kanonik adres ve og:url o alan adına çözülürdü. Bu durumda yazılmazlar (site zaten noindex'tir).
 */
export function pageCanonical(tenant: Pick<Tenant, 'siteAddress'>, path: string): Pick<Metadata, 'alternates'> {
  return tenant.siteAddress === null ? {} : { alternates: { canonical: path } };
}

/** og:url için aynı kural: adressiz kiracıda undefined (anahtar yazılmaz) */
export function shareUrl(tenant: Pick<Tenant, 'siteAddress'>, path: string): string | undefined {
  return tenant.siteAddress === null ? undefined : path;
}

/**
 * Sayfa düzeyinde paylaşım (Open Graph + Twitter) üst verisi. Sayfa openGraph vermezse düzendeki SİTE başlığı ve açıklaması
 * miras kalır; bu yardımcı sayfanın kendi başlığını, açıklamasını ve (kendi adresi varsa) og:url'sini yazar.
 * Görsel sitenin paylaşım görselidir (önizlemede önizleme görseli).
 */
export function pageShare(
  tenant: Pick<Tenant, 'settings' | 'siteAddress'>,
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
export function baseOpenGraph(tenant: Pick<Tenant, 'settings'>) {
  return { locale: 'tr_TR', siteName: tenant.settings.display_name } as const;
}
