import 'server-only';
import { trCevirici, type T } from '@/i18n/cekirdek';
import { ILAN_YOLU } from '@/i18n/tr/site/ilan-yolu';
import { CATEGORY_SLUGS, LISTING_TYPE_SLUGS } from '@/modules/properties/constants';
import type { ListingPreset } from '@/modules/properties/filters';
import { getTaxonomy, type City, type District, type Neighborhood, type Taxonomy } from '@/modules/properties/taxonomy';

export interface ResolvedRegion {
  city: City;
  district?: District;
  neighborhood?: Neighborhood;
  name: string;
  fullName: string;
  path: string;
}

export interface ListingRoute {
  kind: 'listing' | 'region';
  path: string;
  preset: ListingPreset;
  /** Sayfa başlığı (h1) */
  heading: string;
  /** Kısa başlık (breadcrumb, meta) */
  label: string;
  description: string;
  region?: ResolvedRegion;
}

export function regionListingPath(city: string, district?: string | null, neighborhood?: string | null): string {
  return `/${[city, district, neighborhood].filter(Boolean).join('-')}`;
}

/** "ankara-cankaya-kizilay" → il/ilçe/mahalle (slug'lar tire içerebildiği için tüm bölmeler denenir) */
export function resolveRegionSlug(slug: string, tax: Taxonomy): ResolvedRegion | null {
  for (const city of tax.cities) {
    if (slug === city.slug) return { city, name: city.name, fullName: city.name, path: regionListingPath(city.slug) };
    if (!slug.startsWith(`${city.slug}-`)) continue;
    const rest = slug.slice(city.slug.length + 1);
    for (const district of tax.districts.filter((d) => d.city_id === city.id)) {
      if (rest === district.slug) {
        return { city, district, name: district.name, fullName: `${city.name} ${district.name}`, path: regionListingPath(city.slug, district.slug) };
      }
      if (!rest.startsWith(`${district.slug}-`)) continue;
      const nSlug = rest.slice(district.slug.length + 1);
      const neighborhood = tax.neighborhoods.find((n) => n.district_id === district.id && n.slug === nSlug);
      if (neighborhood) {
        return {
          city,
          district,
          neighborhood,
          name: neighborhood.name,
          fullName: `${district.name}, ${neighborhood.name}`,
          path: regionListingPath(city.slug, district.slug, neighborhood.slug),
        };
      }
    }
  }
  return null;
}

type YolT = T<typeof ILAN_YOLU.tr>;

/** Liste cümlelerindeki tip adı: Türkçede veritabanındaki adın küçük harflisi ("daire"), İngilizcede çoğul ad ("Apartments") */
export function tipListeAdi(type: { slug: string; name: string }, t: YolT): string {
  if (t.locale === 'tr') return type.name.toLocaleLowerCase('tr-TR');
  const anahtar = `cogul.${type.slug}`;
  return Object.hasOwn(ILAN_YOLU.tr, anahtar) ? (t as unknown as (k: string) => string)(anahtar) : type.name;
}

/**
 * Tek segmentli listeleme yollarını çözer:
 *   /ilanlar, /satilik, /kiralik, /konut, /ticari, /arsa, /diger,
 *   /satilik-konut, /kiralik-ticari, /satilik-daire, /kiralik-ofis …
 *   /ankara, /ankara-cankaya, /ankara-cankaya-kizilay (bölge filtreleri)
 * `serviceArea`: kiracının hizmet bölgesi metni (ör. "Çankaya ve Ankara genelinde"); ofisin Türkçe metnidir, yalnız Türkçe
 * açıklamanın başına gelir. Yollar her dilde aynıdır; `t` yalnız başlık ve açıklamanın dilini belirler.
 */
export async function resolveListingRoute(slug: string, serviceArea: string | null, t: YolT = trCevirici(ILAN_YOLU)): Promise<ListingRoute | null> {
  const path = `/${slug}`;
  const area = serviceArea && t.locale === 'tr' ? `${serviceArea} ` : '';

  if (slug === 'ilanlar') {
    return { kind: 'listing', path, preset: {}, heading: t('hepsi'), label: t('hepsi'), description: `${area}${t('hepsiAciklama')}`.trim() };
  }

  const lt = LISTING_TYPE_SLUGS[slug];
  if (lt) {
    return { kind: 'listing', path, preset: { listingType: lt }, heading: t(`tur.${lt}`), label: t(`turKisa.${lt}`), description: `${area}${t(`turAciklama.${lt}`)}` };
  }

  const cat = CATEGORY_SLUGS[slug];
  if (cat) {
    return { kind: 'listing', path, preset: { category: cat }, heading: t(`kategori.${cat}`), label: t(`kategoriKisa.${cat}`), description: `${area}${t(`kategoriAciklama.${cat}`)}` };
  }

  const tax = await getTaxonomy();
  const m = /^(satilik|kiralik)-(.+)$/.exec(slug);
  if (m) {
    const listingType = LISTING_TYPE_SLUGS[m[1]];
    const rest = m[2];
    const category = CATEGORY_SLUGS[rest];
    if (category) {
      const kategori = t(`kategoriAdi.${category}`);
      return {
        kind: 'listing',
        path,
        preset: { listingType, category },
        heading: t(`turKategori.${listingType}`, { kategori }),
        label: t(`turKategoriKisa.${listingType}`, { kategori }),
        description: `${area}${t(`turKategoriAciklama.${listingType}`, { kategori })}`,
      };
    }
    const type = tax.propertyTypes.find((x) => x.slug === rest);
    if (type) {
      const tip = tipListeAdi(type, t);
      return {
        kind: 'listing',
        path,
        preset: { listingType, types: [type.slug] },
        heading: t(`turTip.${listingType}`, { tip }),
        label: t(`turTip.${listingType}`, { tip }),
        description: `${area}${t(`turTipAciklama.${listingType}`, { tip })}`,
      };
    }
    return null;
  }

  const region = resolveRegionSlug(slug, tax);
  if (region) {
    // Türkçe sıra ilden mahalleye ("Ankara Etimesgut"), İngilizce sıra tersinedir ("Etimesgut, Ankara")
    const tamAd = t.locale === 'tr' ? region.fullName : [region.neighborhood?.name, region.district?.name, region.city.name].filter(Boolean).join(', ');
    return {
      kind: 'region',
      path: region.path,
      preset: { city: region.city.slug, district: region.district?.slug, neighborhood: region.neighborhood?.slug },
      heading: t('bolge', { bolge: region.name }),
      label: region.name,
      description: t('bolgeAciklama', { bolge: tamAd }),
      region,
    };
  }
  return null;
}
