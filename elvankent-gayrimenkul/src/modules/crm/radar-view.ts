/**
 * P5-2 · Talep Radar ekranı — saf yardımcılar (sayfa, CSV ve birim testi ortak kullanır): adres süzgeçlerinin çözümü,
 * sekme karar sırası, CSV satırları ve harita noktaları. Bu modül hiçbir sayı ÜRETMEZ; bütün sayılar veritabanındaki
 * `crm_radar` / `crm_radar_trend` çıktısından gelir. Bastırılmış (k-anonim) hücre hiçbir yolda sayı olarak yazılmaz.
 */
import { RADAR_K, RADAR_OTHER_CURRENCIES_TEXT, RADAR_SOURCE_LABELS, bandLabel, ratioText, roomLabel } from './radar-shared';
import type { RadarCell, RadarCount, RadarCurrency, RadarFilters, RadarListingType, RadarRegion, RadarScope, RadarSnapshot } from './radar-shared';
import type { RadarError } from './radar';

export const RADAR_SECTIONS = ['genel', 'profil', 'egilim', 'bosluk', 'ilanlar'] as const;
export type RadarSection = (typeof RADAR_SECTIONS)[number];
export const RADAR_SECTION_LABELS: Record<RadarSection, string> = {
  genel: 'Genel',
  profil: 'Talep profili',
  egilim: 'Eğilim',
  bosluk: 'Karşılanmamış talep',
  ilanlar: 'En çok aranan ilanlar',
};
/** P5-3: boşluk bölümleri ayrı RPC (crm_radar_gap) ile, sekmeden bağımsız yüklenir */
export const RADAR_GAP_SECTIONS: readonly RadarSection[] = ['bosluk', 'ilanlar'];
export const isGapSection = (s: RadarSection) => RADAR_GAP_SECTIONS.includes(s);

export const RADAR_CATEGORIES = ['konut', 'ticari', 'arsa', 'diger'] as const;
export type RadarCategory = (typeof RADAR_CATEGORIES)[number];
export const RADAR_CURRENCIES: readonly RadarCurrency[] = ['TRY', 'USD', 'EUR', 'GBP'];

/** Adresteki kısa adlar → veritabanı süzgeci */
const TUR: Record<string, RadarListingType> = { satilik: 'sale', kiralik: 'rent' };
export const RADAR_TUR_SLUG: Record<RadarListingType, string> = { sale: 'satilik', rent: 'kiralik' };
const ID = /^[1-9]\d{0,8}$/;

export interface RadarQuery {
  section: RadarSection;
  filters: Required<Pick<RadarFilters, 'listing_type' | 'currency' | 'scope'>> & {
    category: RadarCategory | null;
    city_id: number | null;
    district_id: number | null;
  };
  /** Eğilim dönemi (PeriodPicker parametreleri aynen taşınır) */
  period: { donem?: string; bas?: string; bit?: string };
  /** Kullanıcıya gösterilen düzeltme notları (geçersiz değer yok sayıldı) */
  notices: string[];
}

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * Adres parametreleri: bolum, tur (satilik | kiralik; asla karışık değil, varsayılan satılık), kategori, il, ilce (yalnız il ile),
 * pb (varsayılan TRY), kapsam (ofis | benim). Geçersiz değer süzgeç dışı bırakılır ve not düşülür; veritabanı ayrıca denetler.
 */
export function parseRadarQuery(sp: Params): RadarQuery {
  const notices: string[] = [];
  const bolum = first(sp.bolum);
  const section: RadarSection = (RADAR_SECTIONS as readonly string[]).includes(bolum ?? '') ? (bolum as RadarSection) : 'genel';
  if (bolum !== undefined && section !== bolum) notices.push('Geçersiz bölüm; genel görünüm gösteriliyor.');

  const tur = first(sp.tur);
  const known = tur !== undefined && Object.hasOwn(TUR, tur);
  if (tur !== undefined && !known) notices.push('Geçersiz ilan türü; satılık gösteriliyor.');
  const listing_type: RadarListingType = known ? TUR[tur] : 'sale';

  const kat = first(sp.kategori);
  let category: RadarCategory | null = null;
  if (kat) {
    if ((RADAR_CATEGORIES as readonly string[]).includes(kat)) category = kat as RadarCategory;
    else notices.push('Geçersiz kategori; bütün kategoriler gösteriliyor.');
  }

  const il = first(sp.il);
  let city_id: number | null = null;
  if (il) {
    if (ID.test(il)) city_id = Number(il);
    else notices.push('Geçersiz il; bütün iller gösteriliyor.');
  }
  const ilce = first(sp.ilce);
  let district_id: number | null = null;
  if (ilce) {
    if (!ID.test(ilce)) notices.push('Geçersiz ilçe; ilçe filtresi uygulanmadı.');
    else if (city_id === null) notices.push('İlçe filtresi için önce il seçin; ilçe filtresi uygulanmadı.');
    else district_id = Number(ilce);
  }

  const pb = first(sp.pb);
  if (pb !== undefined && !(RADAR_CURRENCIES as readonly string[]).includes(pb)) notices.push('Geçersiz para birimi; TL gösteriliyor.');
  const currency: RadarCurrency = pb && (RADAR_CURRENCIES as readonly string[]).includes(pb) ? (pb as RadarCurrency) : 'TRY';

  const kapsam = first(sp.kapsam);
  if (kapsam !== undefined && kapsam !== 'ofis' && kapsam !== 'benim') notices.push('Geçersiz kapsam; ofis geneli gösteriliyor.');
  const scope: RadarScope = kapsam === 'benim' ? 'mine' : 'office';
  const period = { donem: first(sp.donem), bas: first(sp.bas), bit: first(sp.bit) };
  return { section, filters: { listing_type, category, city_id, district_id, currency, scope }, period, notices };
}

/** Veritabanına giden süzgeç: yalnız dolu anahtarlar (bilinmeyen anahtar invalid_filter olur) */
export function radarRpcFilters(q: RadarQuery['filters']): RadarFilters {
  const f: RadarFilters = { listing_type: q.listing_type, currency: q.currency, scope: q.scope };
  if (q.category) f.category = q.category;
  if (q.city_id !== null) f.city_id = q.city_id;
  if (q.district_id !== null) f.district_id = q.district_id;
  return f;
}

/** Adres: varsayılan değerler yazılmaz; patch ile değer değiştirilir (null = kaldır) */
export function radarSearch(
  q: RadarQuery,
  patch: Partial<Record<'bolum' | 'tur' | 'kategori' | 'il' | 'ilce' | 'pb' | 'kapsam', string | null>> = {},
  withPeriod = true,
): URLSearchParams {
  const base: Record<string, string | null> = {
    bolum: q.section === 'genel' ? null : q.section,
    tur: q.filters.listing_type === 'sale' ? null : RADAR_TUR_SLUG[q.filters.listing_type],
    kategori: q.filters.category,
    il: q.filters.city_id === null ? null : String(q.filters.city_id),
    ilce: q.filters.district_id === null ? null : String(q.filters.district_id),
    pb: q.filters.currency === 'TRY' ? null : q.filters.currency,
    kapsam: q.filters.scope === 'mine' ? 'benim' : null,
  };
  const merged = { ...base, ...patch };
  const out = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) if (v) out.set(k, v);
  if (withPeriod) for (const [k, v] of Object.entries(q.period)) if (v) out.set(k, v);
  return out;
}

export const radarHref = (q: RadarQuery, patch: Parameters<typeof radarSearch>[1] = {}, withPeriod = true) => {
  const s = radarSearch(q, patch, withPeriod);
  return `/admin/analitik?sekme=talep${s.size ? `&${s.toString()}` : ''}`;
};

/**
 * Sekme karar sırası (P5-2): RPC her zaman ÖNCE çağrılır. Uygulanmamış veritabanı (not_installed) paket ve yetki
 * durumundan önce gelir (paket anahtarı veritabanında henüz yokken "paketinizde yok" denmez). Sonra paket (Upgrade),
 * yetki, askı, süzgeç / dönem hataları, genel hata. Hata yoksa ve yerel yetki de tutuyorsa içerik gösterilir.
 */
export type RadarView = 'ok' | 'pending' | 'upgrade' | 'forbidden' | 'suspended' | 'invalid_filter' | 'invalid_range' | 'failed';
export function radarView(error: RadarError | null, allowed: boolean): RadarView {
  if (error === 'not_installed') return 'pending';
  if (error === 'feature_unavailable') return 'upgrade';
  if (error === 'forbidden') return 'forbidden';
  if (error === 'subscription_suspended') return 'suspended';
  if (error === 'invalid_filter') return 'invalid_filter';
  if (error === 'invalid_range') return 'invalid_range';
  if (error) return 'failed';
  return allowed ? 'ok' : 'forbidden';
}

/**
 * P5-3 · Boşluk bölümü karar sırası (sekme zaten açılmış: Radar paketi ve yetkisi tamam). Uygulanmamış boşluk fonksiyonu
 * (not_installed) önce; feature_unavailable burada KARAYS Match (match.core) eksikliğidir; too_broad daha dar seçim ister.
 * Bölüm hatası sekmenin geri kalanını (süzgeç, gezinme) etkilemez.
 */
export type RadarGapView = 'ok' | 'pending' | 'upgrade' | 'forbidden' | 'suspended' | 'too_broad' | 'invalid_filter' | 'failed';
export function radarGapView(error: RadarError | null): RadarGapView {
  if (error === 'not_installed') return 'pending';
  if (error === 'feature_unavailable') return 'upgrade';
  if (error === 'forbidden') return 'forbidden';
  if (error === 'subscription_suspended') return 'suspended';
  if (error === 'too_broad') return 'too_broad';
  if (error === 'invalid_filter') return 'invalid_filter';
  if (error) return 'failed';
  return 'ok';
}
/** İlandan KARAYS Match bölümüne (ilan düzenleme sayfasındaki "Uygun müşteriler") */
export const RADAR_MATCH_ANCHOR = 'uygun-musteriler';
export const gapListingHref = (id: string) => `/admin/ilanlar/${encodeURIComponent(id)}#${RADAR_MATCH_ANCHOR}`;

/** CSV / ekran için hücre değeri: bastırılmış hücre HER ZAMAN "<5" (sayı alanı dolu gelse bile yazılmaz) */
export const RADAR_CSV_SUPPRESSED = `<${RADAR_K}`;
export function csvCustomers(cell: RadarCount | null | undefined): string | number {
  if (!cell || cell.suppressed || cell.customers === null || cell.customers === undefined) return RADAR_CSV_SUPPRESSED;
  return cell.customers;
}
export function csvCriteria(cell: RadarCell | null | undefined): string | number {
  if (!cell || cell.suppressed || cell.criteria === null || cell.criteria === undefined) return RADAR_CSV_SUPPRESSED;
  return cell.criteria;
}
/** Ekranda kriter sayısı: bastırılmışsa "<5 · yetersiz veri" metni sayfada yazılır; burada yalnız sayı / null */
export const visibleCriteria = (cell: RadarCell | null | undefined): number | null =>
  !cell || cell.suppressed || cell.criteria === null ? null : cell.criteria;

export const RADAR_LEVEL_LABELS = { city: 'İl', district: 'İlçe', neighborhood: 'Mahalle' } as const;

export interface RadarCsvLabels {
  typeName: (id: number) => string;
  featureName: (id: number) => string;
}
export const RADAR_CSV_COLUMNS = [
  { key: 'section', label: 'Bölüm' },
  { key: 'item', label: 'Satır' },
  { key: 'customers', label: 'Tekil müşteri' },
  { key: 'criteria', label: 'Etkin kriter' },
  { key: 'supply', label: 'Arz (yayındaki ilan)' },
  { key: 'ratio', label: 'Talep / arz' },
  { key: 'value', label: 'Değer (tutar)' },
];
type CsvRow = {
  section: string;
  item: string;
  customers: string | number;
  criteria?: string | number;
  supply?: string | number;
  ratio?: string;
  /** Yalnız bütçe istatistiği satırları: tutar (para birimi satır adında); müşteri sütunu boş kalır */
  value?: string | number;
};

/**
 * CSV satırları (anlık görünüm). Bastırılmış her hücre "<5"; oran yalnız görünür talep ve arz > 0 ise. Kişi bilgisi
 * (ad, iletişim, kimlik, not) çıktıda zaten yoktur; burada da yazılmaz.
 */
export function radarCsvRows(s: RadarSnapshot, labels: RadarCsvLabels): CsvRow[] {
  const rows: CsvRow[] = [];
  const cell = (section: string, item: string, c: RadarCell) => rows.push({ section, item, customers: csvCustomers(c), criteria: csvCriteria(c) });
  const count = (section: string, item: string, c: RadarCount) => rows.push({ section, item, customers: csvCustomers(c) });
  cell('Kartlar', 'Etkin talep', s.totals);
  cell('Kartlar', 'Beklemede', s.totals.on_hold);
  count('Kartlar', 'Konum fark etmez', s.buckets.location_any);
  count('Kartlar', 'Konum belirtilmemiş', s.buckets.location_unknown);
  const lvl = RADAR_LEVEL_LABELS[s.meta.level];
  for (const r of s.regions) {
    rows.push({
      section: `Bölge (${lvl.toLocaleLowerCase('tr-TR')})`,
      item: r.name ?? `#${r.id}`,
      customers: csvCustomers(r),
      supply: r.supply,
      ratio: r.no_supply ? ratioText(r) : r.suppressed || r.demand_supply === null ? '' : ratioText(r),
    });
  }
  if (s.upper) {
    rows.push({
      section: 'Üst bölge geneli',
      item: `${s.upper.name ?? `#${s.upper.id}`} geneli (alt bölgesi belirtilmemiş)`,
      customers: csvCustomers(s.upper),
      supply: s.upper.supply_unspecified,
      ratio: '',
    });
  }
  const b = s.profile.budget;
  const sec = `Bütçe (${b.currency})`;
  for (const band of b.bands) cell(sec, b.currency === 'TRY' ? bandLabel(band.min, band.max) : 'Üst sınır belirtilmiş', band);
  cell(sec, 'Yalnız alt sınır', b.min_only);
  cell(sec, 'Fark etmez', b.any);
  cell(sec, 'Belirtilmemiş', b.unspecified);
  for (const o of b.other_currencies) {
    if (o.insufficient) rows.push({ section: sec, item: RADAR_OTHER_CURRENCIES_TEXT, customers: RADAR_CSV_SUPPRESSED, criteria: RADAR_CSV_SUPPRESSED });
    else cell(sec, `Diğer para birimi: ${o.currency}`, o);
  }
  rows.push({ section: sec, item: `Üst sınır medyanı (${b.currency})`, customers: '', value: b.stats.median === null ? 'yetersiz veri' : b.stats.median });
  rows.push({ section: sec, item: `Üst sınır %90 (${b.currency})`, customers: '', value: b.stats.p90 === null ? 'yetersiz veri' : b.stats.p90 });
  const t = s.profile.property_types;
  for (const it of t.items) count('Tür', labels.typeName(it.id), it);
  count('Tür', 'Fark etmez', t.any);
  count('Tür', 'Belirtilmemiş', t.unspecified);
  if (s.profile.rooms) {
    for (const it of s.profile.rooms.items) count('Oda', roomLabel(it.rooms), it);
    count('Oda', 'Fark etmez', s.profile.rooms.any);
    count('Oda', 'Belirtilmemiş', s.profile.rooms.unspecified);
  }
  for (const it of s.profile.features.required) count('Özellik (zorunlu)', labels.featureName(it.id), it);
  for (const it of s.profile.features.preferred) count('Özellik (tercih)', labels.featureName(it.id), it);
  const m = s.profile.m2;
  for (const band of m.bands) cell('m² (en çok)', bandLabel(band.min, band.max, 'm2'), band);
  cell('m² (en çok)', 'Yalnız alt sınır', m.min_only);
  cell('m² (en çok)', 'Fark etmez', m.any);
  cell('m² (en çok)', 'Belirtilmemiş', m.unspecified);
  for (const k of ['panel', 'web', 'lead'] as const) cell('Kaynak', RADAR_SOURCE_LABELS[k], s.profile.sources[k]);
  return rows;
}

/** Harita: bölge merkezinde daire, yarıçap ∝ √müşteri (piksel, üst sınırlı). Bastırılmış ve 0 hücre ASLA çizilmez. */
export const RADAR_MAP_SCALE = 4;
export const RADAR_MAP_MAX_RADIUS = 34;
export const radarCircleRadius = (customers: number) =>
  Math.min(RADAR_MAP_MAX_RADIUS, Math.round(RADAR_MAP_SCALE * Math.sqrt(Math.max(0, customers)) * 10) / 10);

/** Türkiye sınır kutusu (geniş): 0/0 ya da kutu dışı koordinat "konumu tanımsız" sayılır, haritaya çizilmez */
export const RADAR_TR_BOUNDS = { minLat: 35.5, maxLat: 42.5, minLng: 25.5, maxLng: 45 } as const;
export const radarInTurkey = (lat: number, lng: number) =>
  Number.isFinite(lat) &&
  Number.isFinite(lng) &&
  !(lat === 0 && lng === 0) &&
  lat >= RADAR_TR_BOUNDS.minLat &&
  lat <= RADAR_TR_BOUNDS.maxLat &&
  lng >= RADAR_TR_BOUNDS.minLng &&
  lng <= RADAR_TR_BOUNDS.maxLng;

export interface RadarMapPoint {
  id: number;
  name: string;
  customers: number;
  lat: number;
  lng: number;
  radius: number;
}
export function radarMapPoints(
  regions: Pick<RadarRegion, 'id' | 'name' | 'customers' | 'suppressed'>[],
  coords: (id: number) => { lat: number | null; lng: number | null } | undefined,
): { points: RadarMapPoint[]; missing: { id: number; name: string }[] } {
  const points: RadarMapPoint[] = [];
  const missing: { id: number; name: string }[] = [];
  for (const r of regions) {
    if (r.suppressed || r.customers === null || r.customers <= 0) continue;
    const c = coords(r.id);
    const name = r.name ?? `#${r.id}`;
    const lat = c?.lat === null || c?.lat === undefined ? NaN : Number(c.lat);
    const lng = c?.lng === null || c?.lng === undefined ? NaN : Number(c.lng);
    if (!radarInTurkey(lat, lng)) {
      missing.push({ id: r.id, name });
      continue;
    }
    points.push({ id: r.id, name, customers: r.customers, lat, lng, radius: radarCircleRadius(r.customers) });
  }
  return { points, missing };
}
