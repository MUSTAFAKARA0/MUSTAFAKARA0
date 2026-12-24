import 'server-only';
import { cache } from 'react';
import { cacheTags } from '@/lib/cache-tags';
import { isSupabaseConfigured } from '@/lib/env';
import { chunkIds, fetchAll } from '@/lib/supabase/fetch-all';
import { createPublicClient } from '@/lib/supabase/server';
import type { NeighborhoodKind } from '@/modules/properties/location-search';
import type { Tables } from '@/types/supabase';

export type City = Pick<Tables<'cities'>, 'id' | 'name' | 'slug' | 'latitude' | 'longitude'>;
export type District = Pick<Tables<'districts'>, 'id' | 'city_id' | 'name' | 'slug' | 'latitude' | 'longitude'>;
export type Neighborhood = Pick<Tables<'neighborhoods'>, 'id' | 'district_id' | 'name' | 'slug' | 'latitude' | 'longitude'> & { kind: NeighborhoodKind };
/** Seçim listesindeki mahalle: kendisine bağlı semt adlarıyla */
export type DistrictNeighborhood = Neighborhood & { aliases: { name: string; slug: string }[] };
export type PropertyType = Pick<Tables<'property_types'>, 'id' | 'category' | 'name' | 'slug' | 'sort_order'>;
export type Feature = Pick<Tables<'features'>, 'id' | 'key' | 'label' | 'feature_group' | 'sort_order'>;

export interface Taxonomy {
  cities: City[];
  districts: District[];
  propertyTypes: PropertyType[];
  features: Feature[];
}

const EMPTY: Taxonomy = { cities: [], districts: [], propertyTypes: [], features: [] };
const collator = new Intl.Collator('tr');
const byName = <T extends { name: string }>(a: T, b: T) => collator.compare(a.name, b.name);

/**
 * Platform geneli referans veriler: iller, ilçeler, emlak tipleri, özellikler (1 saat önbellek).
 * Mahalleler burada YOKTUR (Türkiye geneli ~73 bin satır): ilçe ya da kimlikle ayrıca okunur.
 */
export const getTaxonomy = cache(async (): Promise<Taxonomy> => {
  if (!isSupabaseConfigured()) return EMPTY;
  const supabase = createPublicClient([cacheTags.taxonomy], 3600);
  const [cities, districts, types, features] = await Promise.all([
    fetchAll((a, b) => supabase.from('cities').select('id, name, slug, latitude, longitude').order('id').range(a, b)),
    fetchAll((a, b) => supabase.from('districts').select('id, city_id, name, slug, latitude, longitude').order('id').range(a, b)),
    supabase.from('property_types').select('id, category, name, slug, sort_order').order('sort_order'),
    supabase.from('features').select('id, key, label, feature_group, sort_order').order('sort_order'),
  ]);
  const firstError = [cities, districts, types, features].find((r) => r.error)?.error;
  if (firstError) throw new Error(`Referans veriler yüklenemedi: ${firstError.message}`);

  return {
    cities: (cities.data ?? []).sort(byName),
    districts: (districts.data ?? []).sort(byName),
    propertyTypes: types.data ?? [],
    features: features.data ?? [],
  };
});

type NeighborhoodRow = Omit<Neighborhood, 'kind'> & { kind?: string | null };

/** `kind` sütunu olmayan veritabanında her satır mahalledir */
function toNeighborhood(r: NeighborhoodRow): Neighborhood {
  return {
    id: r.id,
    district_id: r.district_id,
    name: r.name,
    slug: r.slug,
    latitude: r.latitude,
    longitude: r.longitude,
    kind: r.kind === 'koy' || r.kind === 'semt' ? r.kind : 'mahalle',
  };
}

/** İlçenin mahalle satırları. Sütun adı yazılmaz ('*'): olmayan `kind` istenirse eski şemada bütün listeler kırılır */
const districtRows = cache(async (districtId: number): Promise<Neighborhood[]> => {
  const supabase = createPublicClient([cacheTags.taxonomy], 3600);
  const { data, error } = await fetchAll((a, b) => supabase.from('neighborhoods').select('*').eq('district_id', districtId).order('id').range(a, b));
  if (error) throw new Error(`Mahalleler yüklenemedi: ${error.message}`);
  return data.map(toNeighborhood).sort(byName);
});

const ALIASES = 'neighborhood_aliases';
type AliasRow = { neighborhood_id: number; name: string; slug: string };
type AliasPage = PromiseLike<{ data: AliasRow[] | null; error: { message: string; code?: string } | null }>;

/** İlçenin semt adları. Yalnız "tablo yok" (geçiş uygulanmamış) boş liste sayılır; başka hata gizlenmez */
async function districtAliases(districtId: number): Promise<AliasRow[]> {
  const supabase = createPublicClient([cacheTags.taxonomy], 3600);
  const { data, error } = await fetchAll<AliasRow, { message: string; code?: string }>(
    (a, b) =>
      supabase
        // Tablo bekleyen geçişte olduğundan üretilmiş tiplerde henüz yok
        .from(ALIASES as 'neighborhoods')
        .select('neighborhood_id, name, slug, neighborhoods!inner()')
        .eq('neighborhoods.district_id', districtId)
        .order('id')
        .range(a, b) as unknown as AliasPage,
  );
  if (!error) return data;
  if ((error.code === '42P01' || error.code === 'PGRST205') && error.message.includes(ALIASES)) return [];
  throw new Error(`Semt adları yüklenemedi: ${error.message}`);
}

/** Bir ilçenin mahalle, köy ve semtleri (seçim kutuları; tarayıcıya yalnız seçilen ilçe gider) */
export async function neighborhoodsOfDistrict(districtId: number): Promise<DistrictNeighborhood[]> {
  if (!isSupabaseConfigured()) return [];
  const [rows, aliases] = await Promise.all([districtRows(districtId), districtAliases(districtId)]);
  return rows.map((n) => ({
    ...n,
    aliases: aliases.filter((a) => a.neighborhood_id === n.id).map((a) => ({ name: a.name, slug: a.slug })).sort(byName),
  }));
}

/** Adres ve süzgeç çözümü: ilçedeki tek mahalle (semt adları okunmaz). Aynı ilçe istek içinde bir kez sorulur */
export async function neighborhoodBySlug(districtId: number, slug: string): Promise<Neighborhood | undefined> {
  if (!isSupabaseConfigured()) return undefined;
  return (await districtRows(districtId)).find((n) => n.slug === slug);
}

/** Kimliği bilinen mahalleler (ad ve nokta göstermek için); olmayan kimlik atlanır */
export async function neighborhoodsByIds(ids: readonly number[]): Promise<Neighborhood[]> {
  if (!isSupabaseConfigured() || !ids.length) return [];
  const supabase = createPublicClient([cacheTags.taxonomy], 3600);
  const unique = [...new Set(ids)].sort((a, b) => a - b).map(String);
  const pages = await Promise.all(chunkIds(unique).map((chunk) => supabase.from('neighborhoods').select('*').in('id', chunk.map(Number))));
  const error = pages.find((p) => p.error)?.error;
  if (error) throw new Error(`Mahalleler yüklenemedi: ${error.message}`);
  return pages.flatMap((p) => p.data ?? []).map(toNeighborhood).sort(byName);
}

export interface LocationLookup {
  city?: City;
  district?: District;
  neighborhood?: Neighborhood;
  /** Slug verildi ama tek bir yere çözülemedi → sonuç boş olmalı */
  invalid: boolean;
  /** İl verilmedi ve ilçe adı birden çok ilde var ("merkez"): seçilebilecek iller. Bu durumda `invalid` de doğrudur */
  ambiguousCities?: City[];
}

/** il/ilçe/mahalle slug'larını kimliklere çözer */
export async function resolveLocation(tax: Pick<Taxonomy, 'cities' | 'districts'>, city?: string, district?: string, neighborhood?: string): Promise<LocationLookup> {
  const c = city ? tax.cities.find((x) => x.slug === city) : undefined;
  if (city && !c) return { invalid: true };
  const candidates = district ? tax.districts.filter((d) => d.slug === district && (!c || d.city_id === c.id)) : [];
  if (candidates.length > 1) return { invalid: true, ambiguousCities: tax.cities.filter((x) => candidates.some((d) => d.city_id === x.id)) };
  const d = candidates[0];
  if (district && !d) return { invalid: true };
  const n = neighborhood && d ? await neighborhoodBySlug(d.id, neighborhood) : undefined;
  if (neighborhood && !n) return { invalid: true };
  return { city: c ?? (d ? tax.cities.find((x) => x.id === d.city_id) : undefined), district: d, neighborhood: n, invalid: false };
}
