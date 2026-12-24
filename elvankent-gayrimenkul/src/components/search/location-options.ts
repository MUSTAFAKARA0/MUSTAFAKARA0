/**
 * Site filtresinin konum kuralları (saf). İlçe adı tek başına kimlik değildir: "Merkez" 51 ilde var.
 * Bu yüzden ilçe seçeneğinin anahtarı "il/ilçe"dir ve mahalleler il + ilçe ile süzülür.
 */
import type { SearchOption } from '@/modules/properties/location-search';
import type { SearchOptions } from '@/modules/properties/search-types';

type Locations = Pick<SearchOptions, 'cities' | 'districts' | 'neighborhoods'>;
export type DistrictOption = SearchOptions['districts'][number];
/** Sorgu ya da form taslağının konum alanları */
export interface LocationValue {
  city?: string;
  district?: string;
  neighborhood?: string;
}

export const districtKey = (d: Pick<DistrictOption, 'citySlug' | 'slug'>) => `${d.citySlug}/${d.slug}`;

/** Seçili ilçe. İl yoksa yalnız ad tek ildeyse çözülür; belirsizse undefined (rastgele il seçilmez) */
export function selectedDistrict(options: Locations, { city, district }: LocationValue): DistrictOption | undefined {
  if (!district) return undefined;
  const hits = options.districts.filter((d) => d.slug === district && (!city || d.citySlug === city));
  return hits.length === 1 ? hits[0] : undefined;
}

export function neighborhoodsOf(options: Locations, d: Pick<DistrictOption, 'citySlug' | 'slug'> | undefined): SearchOptions['neighborhoods'] {
  return d ? options.neighborhoods.filter((n) => n.citySlug === d.citySlug && n.districtSlug === d.slug) : [];
}

const cityNameOf = (options: Locations, slug: string) => options.cities.find((c) => c.slug === slug)?.name;

/** "Etimesgut"; aynı ad ofisin başka ilinde de varsa "Merkez, Bolu" */
export function districtLabel(options: Locations, d: DistrictOption): string {
  const city = options.districts.some((x) => x.name === d.name && x.citySlug !== d.citySlug) ? cityNameOf(options, d.citySlug) : undefined;
  return city ? `${d.name}, ${city}` : d.name;
}

/** Seçili konumun görünen adları; ofisin ilanı olmayan yerde undefined */
export function locationNames(options: Locations, value: LocationValue): { district?: string; neighborhood?: string } {
  const { city, district, neighborhood } = value;
  const d = selectedDistrict(options, value);
  return {
    district: d ? districtLabel(options, d) : options.districts.find((x) => x.slug === district && (!city || x.citySlug === city))?.name,
    neighborhood: neighborhood
      ? options.neighborhoods.find((n) => n.slug === neighborhood && (!district || n.districtSlug === district) && (!city || n.citySlug === city))?.name
      : undefined,
  };
}

export function cityChoices(options: Locations): SearchOption<string>[] {
  return options.cities.map((c) => ({ value: c.slug, label: c.name }));
}

/** İlçe seçenekleri (ilan sayısıyla); aynı adlılar il adıyla ayrılır ve il adıyla da aranır */
export function districtChoices(options: Locations, city?: string): SearchOption<string>[] {
  return options.districts
    .filter((d) => !city || d.citySlug === city)
    .map((d) => {
      const label = districtLabel(options, d);
      return { value: districtKey(d), label: `${label} (${d.count})`, search: label };
    });
}

export function neighborhoodChoices(options: Locations, d: DistrictOption | undefined): SearchOption<string>[] {
  return neighborhoodsOf(options, d).map((n) => ({ value: n.slug, label: `${n.name} (${n.count})`, search: n.name }));
}

/** İlçe seçilince forma yazılacak alanlar; seçim kaldırılınca `city` olduğu gibi kalır */
export function pickDistrict(options: Locations, key: string | null, city: string): { city: string; district: string; neighborhood: string } {
  const d = key === null ? undefined : options.districts.find((x) => districtKey(x) === key);
  return { city: d?.citySlug ?? city, district: d?.slug ?? '', neighborhood: '' };
}
