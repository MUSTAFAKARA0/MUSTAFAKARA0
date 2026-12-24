/**
 * Müşteri listesi · bölge süzgeci (il / ilçe / mahalle). Saf modül: sunucu bileşeni, birim ve güvenlik testleri aynı kuralı paylaşır.
 *
 * Anlam: müşterinin EN AZ BİR ETKİN yapılandırılmış arama kriterinde (status = 'active' ve geçerlilik tarihi yok ya da
 * bugün veya sonrası — Match ile aynı kural; "bugün" Türkiye takvim günü, crm_local_date) seçilen düzeyle BİREBİR eşleşen konum
 * satırı vardır: il görünümünde city_id, ilçe görünümünde district_id, mahalle görünümünde neighborhood_id.
 *
 * "Konum fark etmez" (location_any) kriterlerinin konum satırı yoktur; bu süzgece DAHİL EDİLMEZ (her bölgede sayılmaz).
 * Eski serbest metin talep konumu (leads.desired_location) da kullanılmaz.
 *
 * Görünürlük: sorgu çağıranın oturumuyla çalışır; customers, search_criteria ve search_criteria_locations üzerindeki RLS
 * (kiracı + P2-A crm_scope) aynen uygulanır. Veritabanı değişikliği gerektirmez.
 */

export interface RegionFilter {
  cityId: number;
  districtId?: number;
  neighborhoodId?: number;
}

type Param = string | string[] | undefined;

/** En fazla 9 haneli pozitif tam sayı (int4 sınırı içinde); başka her biçim yok sayılır */
function parseId(value: Param): number | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  if (typeof v !== 'string' || !/^[1-9]\d{0,8}$/.test(v)) return undefined;
  return Number(v);
}

/** URL parametreleri (il, ilce, mahalle). ilce il olmadan, mahalle ilce olmadan anlamsızdır: alt düzey yok sayılır. */
export function parseRegionParams(sp: { il?: Param; ilce?: Param; mahalle?: Param }): RegionFilter | undefined {
  const cityId = parseId(sp.il);
  if (!cityId) return undefined;
  const districtId = parseId(sp.ilce);
  if (!districtId) return { cityId };
  const neighborhoodId = parseId(sp.mahalle);
  return neighborhoodId ? { cityId, districtId, neighborhoodId } : { cityId, districtId };
}

export interface RegionTaxonomy {
  cities: { id: number; name: string }[];
  districts: { id: number; city_id: number; name: string }[];
  neighborhoods: { id: number; district_id: number; name: string }[];
}

export interface ResolvedRegion {
  region?: RegionFilter;
  cityName?: string;
  districtName?: string;
  neighborhoodName?: string;
}

/** Hiyerarşiyi doğrular: bilinmeyen il → süzgeç yok; başka ile ait ilçe / başka ilçeye ait mahalle düşürülür (üst düzey kalır). */
export function resolveRegion(region: RegionFilter | undefined, tax: RegionTaxonomy): ResolvedRegion {
  if (!region) return {};
  const city = tax.cities.find((c) => c.id === region.cityId);
  if (!city) return {};
  const district = region.districtId ? tax.districts.find((d) => d.id === region.districtId && d.city_id === city.id) : undefined;
  if (!district) return { region: { cityId: city.id }, cityName: city.name };
  const hood = region.neighborhoodId ? tax.neighborhoods.find((n) => n.id === region.neighborhoodId && n.district_id === district.id) : undefined;
  if (!hood) return { region: { cityId: city.id, districtId: district.id }, cityName: city.name, districtName: district.name };
  return {
    region: { cityId: city.id, districtId: district.id, neighborhoodId: hood.id },
    cityName: city.name,
    districtName: district.name,
    neighborhoodName: hood.name,
  };
}

/** "Ankara / Etimesgut / Elvankent" */
export function regionLabel(r: ResolvedRegion): string {
  return [r.cityName, r.districtName, r.neighborhoodName].filter(Boolean).join(' / ');
}

/** Sayfa bağlantıları için URL parametreleri */
export function regionSearchParams(region: RegionFilter | undefined): Record<string, string> {
  if (!region) return {};
  return {
    il: String(region.cityId),
    ...(region.districtId ? { ilce: String(region.districtId) } : {}),
    ...(region.districtId && region.neighborhoodId ? { mahalle: String(region.neighborhoodId) } : {}),
  };
}

const istanbulDateFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Türkiye takvim günü, YYYY-AA-GG (veritabanındaki crm_local_date(now()) ile aynı) */
export function istanbulToday(now: Date = new Date()): string {
  return istanbulDateFormatter.format(now);
}

/** customers seçimine eklenecek gömülü kaynak: iki düzey inner join → yalnız eşleşen kriteri olan müşteriler döner */
// i18n-disi: sorgu metni
export const REGION_EMBED = 'bolge:search_criteria!inner(id, konum:search_criteria_locations!inner(id))';

interface RegionFilterable<Q> {
  eq(column: string, value: unknown): Q;
  or(filters: string, options?: { referencedTable?: string }): Q;
}

/** Süzgeci sorguya uygular (REGION_EMBED seçimde olmalı). `today` yalnız YYYY-AA-GG kabul edilir (or() metnine güvenle girer). */
export function applyRegionFilter<Q extends RegionFilterable<Q>>(query: Q, region: RegionFilter, today: string): Q {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new Error('Geçersiz tarih'); // i18n-disi: yalnız sunucu günlüğü
  let q = query.eq('bolge.status', 'active');
  q = q.or(`valid_until.is.null,valid_until.gte.${today}`, { referencedTable: 'bolge' });
  q = q.eq('bolge.konum.city_id', region.cityId);
  if (region.districtId) q = q.eq('bolge.konum.district_id', region.districtId);
  if (region.districtId && region.neighborhoodId) q = q.eq('bolge.konum.neighborhood_id', region.neighborhoodId);
  return q;
}

/**
 * Sayfa için doğrulanmış bölge: kriter okuma izni yoksa (ya da taksonomi yüklenemediyse) URL'deki il / ilce / mahalle
 * tamamen yok sayılır; süzgeç sorguya eklenmez.
 */
export function regionFromSearchParams(
  sp: { il?: Param; ilce?: Param; mahalle?: Param },
  enabled: boolean,
  tax: RegionTaxonomy | null,
): ResolvedRegion {
  if (!enabled || !tax) return {};
  return resolveRegion(parseRegionParams({ il: sp.il, ilce: sp.ilce, mahalle: sp.mahalle }), tax);
}

/** Müşteri listesi bağlantısı: diğer süzgeçler + bölge + sayfa (1. sayfada `sayfa` yazılmaz) */
export function customerListHref(base: Record<string, string>, region: RegionFilter | undefined, page: number): string {
  const qs = new URLSearchParams({ ...base, ...regionSearchParams(region), ...(page > 1 ? { sayfa: String(page) } : {}) }).toString();
  return qs ? `/admin/musteriler?${qs}` : '/admin/musteriler';
}

export interface QueryErrorLike {
  code?: string | null;
  message?: string | null;
}

const CRITERIA_TABLE = 'search_criteria(?:_locations)?';
/** Süzgecin kriter tablolarında kullandığı sütunlar (PostgREST gömülü takma adı: search_criteria_1, search_criteria_locations_2) */
const CRITERIA_COLUMN = '(?:id|status|valid_until|city_id|district_id|neighborhood_id)';
const EXPECTED_MISSING: Record<string, RegExp> = {
  // Tablo yok (SC uygulanmamış)
  '42P01': new RegExp(`^relation "(?:public\\.)?${CRITERIA_TABLE}" does not exist$`),
  PGRST205: new RegExp(`^Could not find the table '(?:public\\.)?${CRITERIA_TABLE}' in the schema cache$`),
  // İlişki yok (tablo ya da yabancı anahtar eksik)
  PGRST200: new RegExp(`^Could not find a relationship between '(?:customers|search_criteria)' and '${CRITERIA_TABLE}' in the schema cache$`),
  // Kriter tablosunda süzgecin kullandığı sütun eksik (eski SC sürümü)
  '42703': new RegExp(`^column ${CRITERIA_TABLE}(?:_\\d+)?\\.${CRITERIA_COLUMN} does not exist$`),
};

/**
 * Bölge süzgeçli sorgu hatası: yalnız kriter tablolarının / ilişkisinin / süzgeç sütunlarının eksik olduğu (şema henüz uygulanmamış)
 * durum 'unavailable'dır. Başka her hata (müşteri tablosunda tanımsız sütun gibi gerçek yazım / şema hataları, zaman aşımı,
 * yetki) 'unexpected': gizlenmez. Her iki durum da çağıran tarafından raporlanır.
 */
export function classifyRegionError(error: QueryErrorLike): 'unavailable' | 'unexpected' {
  const re = error.code ? EXPECTED_MISSING[error.code] : undefined;
  return re && typeof error.message === 'string' && re.test(error.message) ? 'unavailable' : 'unexpected';
}
