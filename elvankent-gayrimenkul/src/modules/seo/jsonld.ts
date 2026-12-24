import { trCevirici, type T } from '@/i18n/cekirdek';
import { dildekiYol, dilliYol } from '@/i18n/yol';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import { openingHoursSchema, parseOpeningHours } from '@/modules/content/hours';
import { safeExternalHref } from '@/lib/safe-url';
import { brandingUrl, mediaUrl } from '@/modules/media/variants';
import { jsonLdTelephone, jsonLdUrl as tenantUrl, listingJsonLdDescription } from '@/modules/seo/jsonld-text';
import { siteOgImage } from '@/modules/seo/og';
import type { PropertyDetail } from '@/modules/properties/types';
import type { Tenant } from '@/platform/tenant/tenant';

/**
 * Schema.org yapılandırılmış verileri.
 *
 * Google Search Central (Temmuz 2026) desteklenen özellikleri esas alınmıştır:
 *  - Organization / LocalBusiness (RealEstateAgent): LocalBusiness için zorunlu
 *    alanlar name + address'tir; adres girilmemişse Organization kullanılır.
 *  - WebSite: site adı (SearchAction/sitelinks arama kutusu Google tarafından
 *    kaldırıldığı için eklenmez).
 *  - BreadcrumbList.
 *  - BlogPosting (Article).
 * Google'ın emlak ilanı için bir zengin sonuç türü YOKTUR. İlanlarda
 * schema.org'un RealEstateListing tipi (pending.schema.org) yalnızca içeriği
 * tanımlamak için kullanılır; zengin sonuç garantisi yoktur. Gerçek olmayan
 * puan/yorum (aggregateRating, review) ASLA eklenmez.
 */

function absolute(tenant: Tenant, pathOrUrl: string): string {
  return /^https?:\/\//.test(pathOrUrl) ? pathOrUrl : tenantUrl(tenant, pathOrUrl);
}

/** Sayfanın kendi dilindeki adresi; kuruluş kimliği (@id) ve adresi iki dilde AYNIDIR */
const dildekiUrl = (tenant: Tenant, path: string) => tenantUrl(tenant, dildekiYol(tenant.locale ?? 'tr', path));

export function organizationId(tenant: Tenant): string {
  return tenantUrl(tenant, '/#organization');
}

export function organizationJsonLd(tenant: Tenant, seo?: { schemaType: 'RealEstateAgent' | 'LocalBusiness' | 'Organization'; priceRange?: string }) {
  const s = tenant.settings;
  // Ofisin tanıtımı Türkçedir: İngilizce sayfada yazılmaz
  const description = tenant.locale === 'en' ? null : (s.description ?? s.tagline);
  // M-01: yalnız http(s) adresleri (veritabanında kalmış başka şemalı değer yapılandırılmış veriye girmez)
  const sameAs = [s.instagram_url, s.facebook_url, s.x_url, s.youtube_url, s.linkedin_url, s.tiktok_url].map(safeExternalHref).filter((v): v is string => Boolean(v));
  const hasAddress = Boolean(s.address_line && s.address_city);
  const logo = brandingUrl(s.logo_url);
  const hours = parseOpeningHours(s.opening_hours);

  return {
    '@context': 'https://schema.org',
    // Adres yoksa yerel işletme türleri kullanılmaz (Google gereği); site SEO ayarı türü seçebilir
    '@type': hasAddress ? (seo?.schemaType ?? 'RealEstateAgent') : 'Organization',
    ...(hasAddress && seo?.priceRange ? { priceRange: seo.priceRange } : {}),
    '@id': organizationId(tenant),
    name: s.display_name,
    ...(s.legal_name ? { legalName: s.legal_name } : {}),
    url: tenantUrl(tenant, '/'),
    ...(logo ? { logo: absolute(tenant, logo) } : {}),
    image: absolute(tenant, siteOgImage({ settings: s }).url),
    ...(description ? { description } : {}),
    ...(s.phone ? { telephone: jsonLdTelephone(s.phone) } : {}),
    ...(s.email ? { email: s.email } : {}),
    ...(hasAddress
      ? {
          address: {
            '@type': 'PostalAddress',
            streetAddress: s.address_line,
            ...(s.address_district ? { addressLocality: s.address_district } : {}),
            addressRegion: s.address_city,
            ...(s.postal_code ? { postalCode: s.postal_code } : {}),
            addressCountry: 'TR',
          },
        }
      : {}),
    ...(hasAddress && s.office_latitude !== null && s.office_longitude !== null
      ? { geo: { '@type': 'GeoCoordinates', latitude: Number(s.office_latitude), longitude: Number(s.office_longitude) } }
      : {}),
    ...(hasAddress && hours.length ? { openingHoursSpecification: openingHoursSchema(hours) } : {}),
    ...(s.service_area ? { areaServed: s.service_area } : {}),
    ...(sameAs.length ? { sameAs } : {}),
  };
}

export function websiteJsonLd(tenant: Tenant) {
  const en = tenant.locale === 'en';
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': tenantUrl(tenant, en ? '/en#website' : '/#website'),
    name: tenant.settings.display_name,
    url: dildekiUrl(tenant, '/'),
    inLanguage: en ? 'en-GB' : 'tr-TR', // i18n-disi: dil kodu
    publisher: { '@id': organizationId(tenant) },
  };
}

export interface Crumb {
  /** Çevrilmemiş ofis metni (ilan, yazı başlığı): İngilizce sayfada `lang="tr"` */
  dil?: 'tr';
  name: string;
  path: string;
}

export function breadcrumbJsonLd(tenant: Tenant, items: Crumb[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: tenantUrl(tenant, dilliYol(tenant.locale ?? 'tr', item.path)),
    })),
  };
}

/** İngilizce sayfada içeriğin kendi dili: çevrildiyse en-GB, yoksa tr-TR (Türkçe sayfanın çıktısı değişmez) */
const icerikDili = (tenant: Tenant, ceviri: 'en' | undefined) => (tenant.locale === 'en' ? { inLanguage: ceviri ? 'en-GB' : 'tr-TR' } : {}); // i18n-disi: dil kodu

function accommodationType(p: PropertyDetail): string {
  if (p.category !== 'konut') return 'Place';
  if (['mustakil-ev', 'villa'].includes(p.typeSlug)) return 'SingleFamilyResidence';
  if (['daire', 'rezidans', 'dubleks'].includes(p.typeSlug)) return 'Apartment';
  return 'Accommodation';
}

/** `t`: sayfa dilinin etiket çeviricisi. İngilizce sayfada ilan metninin dili ayrıca yazılır */
export function listingJsonLd(tenant: Tenant, p: PropertyDetail, t: T<typeof ILAN.tr> = trCevirici(ILAN)) {
  const url = dildekiUrl(tenant, `/ilan/${p.slug}`);
  const place: Record<string, unknown> = {
    '@type': accommodationType(p),
    name: p.title,
    address: {
      '@type': 'PostalAddress',
      addressLocality: [p.neighborhoodName, p.districtName].filter(Boolean).join(', '),
      addressRegion: p.cityName,
      addressCountry: 'TR',
    },
  };
  if (p.grossM2) place.floorSize = { '@type': 'QuantitativeValue', value: p.grossM2, unitCode: 'MTK' };
  if (p.category === 'konut' && p.roomCount !== null) {
    place.numberOfRooms = p.roomCount + (p.livingRoomCount ?? 0);
    place.numberOfBedrooms = p.roomCount;
  }
  if (p.bathroomCount) place.numberOfBathroomsTotal = p.bathroomCount;
  // Yaklaşık/mahalle konumu yanıltıcı olmasın diye yalnızca kesin konum paylaşılır
  if (p.locationPrecision === 'exact' && p.latitude !== null && p.longitude !== null) {
    place.geo = { '@type': 'GeoCoordinates', latitude: p.latitude, longitude: p.longitude };
  }

  return {
    '@context': 'https://schema.org',
    '@type': 'RealEstateListing',
    '@id': url,
    url,
    name: p.title,
    description: listingJsonLdDescription(p.seoDescription, p.description),
    datePosted: p.publishedAt ?? p.createdAt,
    dateModified: p.updatedAt,
    image: p.images.slice(0, 8).map((img) => absolute(tenant, mediaUrl(img, 1440))),
    identifier: p.referenceNo,
    category: `${t(`tur.${p.listingType}`)} ${t(`kategori.${p.category}`)}`,
    ...icerikDili(tenant, p.ceviri),
    about: place,
    ...(p.price
      ? {
          offers: {
            '@type': 'Offer',
            price: p.price,
            priceCurrency: p.currency,
            availability: p.status === 'published' ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
            businessFunction:
              p.listingType === 'rent' ? 'http://purl.org/goodrelations/v1#LeaseOut' : 'http://purl.org/goodrelations/v1#Sell',
            seller: { '@id': organizationId(tenant) },
          },
        }
      : {}),
  };
}

export function articleJsonLd(
  tenant: Tenant,
  post: { slug: string; title: string; excerpt: string | null; publishedAt: string; updatedAt: string; imageUrl: string | null; ceviri?: 'en' },
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    ...(post.excerpt ? { description: post.excerpt } : {}),
    url: dildekiUrl(tenant, `/blog/${post.slug}`),
    mainEntityOfPage: dildekiUrl(tenant, `/blog/${post.slug}`),
    ...icerikDili(tenant, post.ceviri),
    datePublished: post.publishedAt,
    dateModified: post.updatedAt,
    ...(post.imageUrl ? { image: [absolute(tenant, post.imageUrl)] } : {}),
    author: { '@type': 'Organization', name: tenant.settings.display_name, url: tenantUrl(tenant, '/') },
    publisher: { '@id': organizationId(tenant) },
  };
}
