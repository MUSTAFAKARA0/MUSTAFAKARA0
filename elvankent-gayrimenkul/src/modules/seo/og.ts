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
  return { url: `/ilan/${p.slug}/og?v=${version(p.updatedAt)}`, width: 1200, height: 630, alt: p.title };
}

/**
 * Sayfa düzeyinde paylaşım (Open Graph + Twitter) üst verisi. Sayfa openGraph vermezse düzendeki SİTE başlığı ve açıklaması
 * miras kalır (paylaşımda her sayfa aynı başlıkla görünür, og:url eksik kalır); bu yardımcı sayfanın kendi başlığını,
 * açıklamasını ve kanonik yolunu yazar. Görsel sitenin paylaşım görselidir.
 */
export function pageShare(tenant: Pick<Tenant, 'settings'>, p: { title: string; description?: string; path: string }): Required<Pick<Metadata, 'openGraph' | 'twitter'>> {
  const image = siteOgImage(tenant);
  return {
    openGraph: { type: 'website', ...baseOpenGraph(tenant), title: p.title, description: p.description, url: p.path, images: [image] },
    twitter: { card: 'summary_large_image', title: p.title, description: p.description, images: [image] },
  };
}

/** Sayfa düzeyindeki openGraph nesnesi yerleşimdekini tamamen değiştirdiği için ortak alanlar */
export function baseOpenGraph(tenant: Pick<Tenant, 'settings'>) {
  return { locale: 'tr_TR', siteName: tenant.settings.display_name } as const;
}
