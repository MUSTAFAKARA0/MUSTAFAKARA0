/**
 * P5-2 · Talep Radar ekranı — saf yardımcılar (sayfa, CSV ve birim testi ortak kullanır): adres süzgeçlerinin çözümü,
 * sekme karar sırası, CSV satırları ve harita noktaları. Bu modül hiçbir sayı ÜRETMEZ; bütün sayılar veritabanındaki
 * `crm_radar` / `crm_radar_trend` çıktısından gelir. Bastırılmış (k-anonim) hücre hiçbir yolda sayı olarak yazılmaz.
 */
import { etiketHaritasi, trCevirici } from '@/i18n/cekirdek';
import { TALEP_RADAR } from '@/i18n/tr/panel/talep-radar';
import { RADAR_K, bandLabel, ratioText, roomLabel } from './radar-shared';
import type { RadarT, RadarCell, RadarCount, RadarCurrency, RadarFilters, RadarListingType, RadarRegion, RadarScope, RadarSnapshot } from './radar-shared';
import type { RadarError } from './radar';

const TR = trCevirici(TALEP_RADAR);

export const RADAR_SECTIONS = ['genel', 'profil', 'egilim', 'bosluk', 'ilanlar'] as const;
export type RadarSection = (typeof RADAR_SECTIONS)[number];
export const radarSectionLabels = (t: RadarT): Record<RadarSection, string> => etiketHaritasi(TALEP_RADAR, 'bolum', t);
export const RADAR_SECTION_LABELS = radarSectionLabels(TR);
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
export function parseRadarQuery(sp: Params, t: RadarT = TR): RadarQuery {
  const notices: string[] = [];
  const bolum = first(sp.bolum);
  const section: RadarSection = (RADAR_SECTIONS as readonly string[]).includes(bolum ?? '') ? (bolum as RadarSection) : 'genel';
  if (bolum !== undefined && section !== bolum) notices.push(t('not.bolum'));

  const tur = first(sp.tur);
  const known = tur !== undefined && Object.hasOwn(TUR, tur);
  if (tur !== undefined && !known) notices.push(t('not.tur'));
  const listing_type: RadarListingType = known ? TUR[tur] : 'sale';

  const kat = first(sp.kategori);
  let category: RadarCategory | null = null;
  if (kat) {
    if ((RADAR_CATEGORIES as readonly string[]).includes(kat)) category = kat as RadarCategory;
    else notices.push(t('not.kategori'));
  }

  const il = first(sp.il);
  let city_id: number | null = null;
  if (il) {
    if (ID.test(il)) city_id = Number(il);
    else notices.push(t('not.il'));
  }
  const ilce = first(sp.ilce);
  let district_id: number | null = null;
  if (ilce) {
    if (!ID.test(ilce)) notices.push(t('not.ilce'));
    else if (city_id === null) notices.push(t('not.ilceIcinIl'));
    else district_id = Number(ilce);
  }

  const pb = first(sp.pb);
  if (pb !== undefined && !(RADAR_CURRENCIES as readonly string[]).includes(pb)) notices.push(t('not.para'));
  const currency: RadarCurrency = pb && (RADAR_CURRENCIES as readonly string[]).includes(pb) ? (pb as RadarCurrency) : 'TRY';

  const kapsam = first(sp.kapsam);
  if (kapsam !== undefined && kapsam !== 'ofis' && kapsam !== 'benim') notices.push(t('not.kapsam'));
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

export const radarLevelLabels = (t: RadarT) => etiketHaritasi(TALEP_RADAR, 'duzey', t);
export const RADAR_LEVEL_LABELS = radarLevelLabels(TR);

export interface RadarCsvLabels {
  typeName: (id: number) => string;
  featureName: (id: number) => string;
  /** İngilizcede oda yazımı (lib/format.ts); verilmezse "3+1" */
  formatRooms?: (kod: string) => string | null;
}
export const radarCsvColumns = (t: RadarT = TR) => [
  { key: 'section', label: t('csv.bolum') },
  { key: 'item', label: t('csv.satir') },
  { key: 'customers', label: t('tekilMusteriBaslik') },
  { key: 'criteria', label: t('etkinKriter') },
  { key: 'supply', label: t('csv.arzSutunu') },
  { key: 'ratio', label: t('talepArz') },
  { key: 'value', label: t('csv.deger') },
];
export const RADAR_CSV_COLUMNS = radarCsvColumns();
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
export function radarCsvRows(s: RadarSnapshot, labels: RadarCsvLabels, t: RadarT = TR): CsvRow[] {
  const rows: CsvRow[] = [];
  const cell = (section: string, item: string, c: RadarCell) => rows.push({ section, item, customers: csvCustomers(c), criteria: csvCriteria(c) });
  const count = (section: string, item: string, c: RadarCount) => rows.push({ section, item, customers: csvCustomers(c) });
  cell(t('csv.kartlar'), t('csv.etkinTalep'), s.totals);
  cell(t('csv.kartlar'), t('beklemede'), s.totals.on_hold);
  count(t('csv.kartlar'), t('konumFarkEtmez'), s.buckets.location_any);
  count(t('csv.kartlar'), t('konumBelirtilmemis'), s.buckets.location_unknown);
  const lvl = radarLevelLabels(t)[s.meta.level];
  for (const r of s.regions) {
    rows.push({
      section: t('csv.bolge', { duzey: lvl.toLocaleLowerCase(t.locale) }),
      item: r.name ?? `#${r.id}`,
      customers: csvCustomers(r),
      supply: r.supply,
      ratio: r.no_supply ? ratioText(r, t) : r.suppressed || r.demand_supply === null ? '' : ratioText(r, t),
    });
  }
  if (s.upper) {
    rows.push({
      section: t('csv.ustBolge'),
      item: t('csv.ustBolgeSatiri', { ad: s.upper.name ?? `#${s.upper.id}` }),
      customers: csvCustomers(s.upper),
      supply: s.upper.supply_unspecified,
      ratio: '',
    });
  }
  const b = s.profile.budget;
  const sec = t('csv.butce', { para: b.currency });
  for (const band of b.bands) cell(sec, b.currency === 'TRY' ? bandLabel(band.min, band.max, 'money', t) : t('csv.ustSinirVar'), band);
  cell(sec, t('csv.yalnizAlt'), b.min_only);
  cell(sec, t('farkEtmez'), b.any);
  cell(sec, t('belirtilmemis'), b.unspecified);
  for (const o of b.other_currencies) {
    if (o.insufficient) rows.push({ section: sec, item: t('digerParaYetersiz'), customers: RADAR_CSV_SUPPRESSED, criteria: RADAR_CSV_SUPPRESSED });
    else cell(sec, t('digerPara', { para: o.currency }), o);
  }
  rows.push({ section: sec, item: t('csv.medyan', { para: b.currency }), customers: '', value: b.stats.median === null ? t('yetersizVeri') : b.stats.median });
  rows.push({ section: sec, item: t('csv.yuzde90', { para: b.currency }), customers: '', value: b.stats.p90 === null ? t('yetersizVeri') : b.stats.p90 });
  const tur = s.profile.property_types;
  for (const it of tur.items) count(t('tur'), labels.typeName(it.id), it);
  count(t('tur'), t('farkEtmez'), tur.any);
  count(t('tur'), t('belirtilmemis'), tur.unspecified);
  if (s.profile.rooms) {
    for (const it of s.profile.rooms.items) count(t('oda'), roomLabel(it.rooms, t, labels.formatRooms), it);
    count(t('oda'), t('farkEtmez'), s.profile.rooms.any);
    count(t('oda'), t('belirtilmemis'), s.profile.rooms.unspecified);
  }
  for (const it of s.profile.features.required) count(t('csv.zorunlu'), labels.featureName(it.id), it);
  for (const it of s.profile.features.preferred) count(t('csv.tercih'), labels.featureName(it.id), it);
  const m = s.profile.m2;
  for (const band of m.bands) cell(t('metrekare'), bandLabel(band.min, band.max, 'm2', t), band);
  cell(t('metrekare'), t('csv.yalnizAlt'), m.min_only);
  cell(t('metrekare'), t('farkEtmez'), m.any);
  cell(t('metrekare'), t('belirtilmemis'), m.unspecified);
  const kaynaklar = etiketHaritasi(TALEP_RADAR, 'kaynak', t);
  for (const k of ['panel', 'web', 'lead'] as const) cell(t('kaynak'), kaynaklar[k], s.profile.sources[k]);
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
