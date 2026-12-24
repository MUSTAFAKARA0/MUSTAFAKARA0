/**
 * P5-1 · Talep Radar — saf yardımcılar (istemci ve birim testinde de kullanılır): çıktı tipleri, sabit bant tanımları ve
 * etiketleri, k-anonim hücre metni. Sayıların tamamı veritabanında `crm_radar` / `crm_radar_trend` ile hesaplanır; bu modül
 * hiçbir sayı üretmez, yalnız gösterir. Bant sınırları pending migration'daki dizilerle BİREBİR aynıdır (birim testi denetler).
 */

import { etiketHaritasi, trCevirici, type Locale, type T } from '@/i18n/cekirdek';
import { TALEP_RADAR } from '@/i18n/tr/panel/talep-radar';
import { formatDecimal, formatNumber } from '@/lib/format';

/* Metin üreten işlevler `t` alır (varsayılan Türkçe); aynı metnin sabitleri Türkçedir */
export type RadarT = T<typeof TALEP_RADAR.tr>;
const TR = trCevirici(TALEP_RADAR);

/** k-anonimlik eşiği: her sayı hücresinde (üst kartlar dahil) tekil müşteri 1–4 ise sayı gösterilmez; gerçek bölüntülerde
 *  ikincil bastırma da uygulanır (tek bastırılmış hücre toplamdan çıkarılamasın) */
export const RADAR_K = 5;
/** Eğilim penceresi kova sınırlarına genişletildikten sonra en az bu kadar gün olmalı (fark alma koruması) */
export const RADAR_TREND_MIN_DAYS = 28;
export const suppressedText = (t: RadarT = TR) => t('gizliHucre', { k: RADAR_K });
export const RADAR_SUPPRESSED_TEXT = suppressedText();
export const RADAR_NO_SUPPLY_TEXT = TR('arzYok');
export const RADAR_OTHER_CURRENCIES_TEXT = TR('digerParaYetersiz');

export type RadarListingType = 'sale' | 'rent';
export type RadarCurrency = 'TRY' | 'USD' | 'EUR' | 'GBP';
export type RadarLevel = 'city' | 'district' | 'neighborhood';
export type RadarScope = 'office' | 'mine';

/** Süzgeç (veritabanı bilinmeyen anahtarı `invalid_filter` ile reddeder) */
export type RadarFilters = {
  listing_type: RadarListingType;
  category?: 'konut' | 'ticari' | 'arsa' | 'diger' | null;
  city_id?: number | null;
  district_id?: number | null;
  currency?: RadarCurrency;
  scope?: RadarScope;
};

/** Bastırılmış hücrede sayılar NULL'dır; 0 gerçek sıfırdır */
export interface RadarCell {
  customers: number | null;
  criteria: number | null;
  suppressed: boolean;
}
/** Bölüntü dışı hücre (bölge, üst bölge, konum kovaları, tür / oda / özellik): yalnız tekil müşteri sayısı, kriter sayısı YOK */
export interface RadarCount {
  customers: number | null;
  suppressed: boolean;
}
export interface RadarBand extends RadarCell {
  min: number;
  max: number | null;
}
export interface RadarRegion extends RadarCount {
  id: number;
  name: string | null;
  supply: number;
  /** Talep / arz; pay bastırılmışsa ya da arz 0 ise NULL */
  demand_supply: number | null;
  no_supply: boolean;
}
/** Bütçe istatistiği: medyan yalnız tekil müşteri ≥ 5, %90 yalnız ≥ 10 (örneklem sayısı dönmez) */
export interface RadarStat {
  median: number | null;
  p90: number | null;
}

export interface RadarSnapshot {
  meta: {
    as_of: string;
    today: string;
    data_since: string | null;
    scope: RadarScope;
    k: number;
    level: RadarLevel;
    filters: { listing_type: RadarListingType; category: string | null; city_id: number | null; district_id: number | null; currency: RadarCurrency };
  };
  /** Üst kartlar da k-anonim hücredir (dar süzgeçte bastırılabilir) */
  totals: RadarCell & { on_hold: RadarCell };
  regions: RadarRegion[];
  /** Üst bölge geneli (ilçesi / mahallesi boş kriterler); il görünümünde NULL */
  upper: (RadarCount & { level: 'city' | 'district'; id: number; name: string | null; supply_unspecified: number }) | null;
  /** Çift: biri bastırılmışsa diğeri de bastırılır */
  buckets: { location_any: RadarCount; location_unknown: RadarCount };
  profile: {
    budget: {
      currency: RadarCurrency;
      /** TRY: OD-7 bantları; diğer para birimi: tek açık bant [0, ∞) */
      bands: RadarBand[];
      min_only: RadarCell;
      any: RadarCell;
      unspecified: RadarCell;
      other_currencies: ({ currency: null; insufficient: true } | (RadarCell & { currency: RadarCurrency; insufficient: false }))[];
      stats: RadarStat;
    };
    property_types: { items: (RadarCount & { id: number })[]; any: RadarCount; unspecified: RadarCount };
    rooms: { items: (RadarCount & { rooms: number })[]; any: RadarCount; unspecified: RadarCount } | null;
    features: { required: (RadarCount & { id: number })[]; preferred: (RadarCount & { id: number })[] };
    m2: { bands: RadarBand[]; min_only: RadarCell; any: RadarCell; unspecified: RadarCell };
    sources: Record<'panel' | 'web' | 'lead', RadarCell>;
  };
}

export interface RadarTrend {
  meta: {
    as_of: string;
    /** as_of İstanbul gününün başına yuvarlanır (o günün olayları sayılmaz) */
    as_of_day: string;
    /** Yalnız tamamlanmış kovalar raporlanır: as_of gününü içeren kova dışarıda; son tamamlanmış gün */
    complete_until: string;
    /** from / to kova sınırlarına genişletilmiş pencere (en az 28 gün); requested_* istenen aralık */
    window: { from: string; to: string; requested_from: string; requested_to: string; start: string; end: string };
    granularity: 'week' | 'month';
    data_since: string | null;
    scope: RadarScope;
    k: number;
    filters: { listing_type: RadarListingType; category: string | null; city_id: number | null; district_id: number | null };
  };
  /** Dönem toplamları: yalnız tekil müşteri, k-anonim */
  totals: { new: RadarCount; fulfilled: RadarCount; cancelled: RadarCount };
  /** Yalnız tamamlanmış kovalar; hücreler yalnız tekil müşteri (kriter sayısı yok) */
  series: { start: string; end: string; new: RadarCount; fulfilled: RadarCount; cancelled: RadarCount }[];
}

/**
 * OD-7 sabit bütçe bantları (yalnız TRY; alt sınırlar, yarı açık [alt, üst), son bant üstü açık). Veritabanı ile aynı.
 * Satılık: <2M, 2–4M, 4–6M, 6–10M, 10–20M, 20M+ · Kiralık: <15B, 15–25B, 25–40B, 40–60B, 60B+
 */
export const BUDGET_BANDS_TRY: Record<RadarListingType, readonly number[]> = {
  sale: [0, 2_000_000, 4_000_000, 6_000_000, 10_000_000, 20_000_000],
  rent: [0, 15_000, 25_000, 40_000, 60_000],
};
/** m² bantları (en çok m²'ye göre) — veritabanı ile aynı */
export const M2_BANDS: readonly number[] = [0, 75, 100, 150, 200, 300];

/** Değerin bandı (sınır değer üst banda düşer: 4.000.000 → [4M, 6M)); geçersiz değerde -1 */
export function bandIndex(bounds: readonly number[], value: number): number {
  if (!Number.isFinite(value) || value < bounds[0]) return -1;
  for (let i = bounds.length - 1; i >= 0; i--) if (value >= bounds[i]) return i;
  return -1;
}

const compact = (v: number, t: RadarT) => {
  if (v >= 1_000_000) return t('bant.milyon', { sayi: formatDecimal(Number((v / 1_000_000).toFixed(1)), {}, t.locale) });
  if (v >= 1_000) return t('bant.bin', { sayi: formatDecimal(Number((v / 1_000).toFixed(1)), {}, t.locale) });
  return formatDecimal(v, {}, t.locale);
};

/** Bant etiketi: "< 2 M", "2 M – 4 M", "20 M ve üzeri"; m² için birim "m²" */
export function bandLabel(min: number, max: number | null, unit: 'money' | 'm2' = 'money', t: RadarT = TR): string {
  const fmt = unit === 'm2' ? (v: number) => `${formatDecimal(v, {}, t.locale)} m²` : (v: number) => compact(v, t);
  if (max === null) return t('bant.ustu', { alt: fmt(min) });
  if (min === 0) return `< ${fmt(max)}`;
  return `${fmt(min)} – ${fmt(max)}`;
}

/** Hücre metni: bastırılmışsa "<5 · yetersiz veri"; değilse müşteri sayısı (0 gerçek sıfırdır) */
export function cellText(cell: RadarCount | null | undefined, t: RadarT = TR): string {
  if (!cell || cell.suppressed || cell.customers === null) return suppressedText(t);
  return formatNumber(cell.customers, t.locale);
}

/** Talep / arz metni */
export function ratioText(region: Pick<RadarRegion, 'demand_supply' | 'no_supply' | 'suppressed'>, t: RadarT = TR): string {
  if (region.no_supply) return t('arzYok');
  if (region.suppressed || region.demand_supply === null) return '—';
  return formatDecimal(region.demand_supply, { maximumFractionDigits: 2 }, t.locale);
}

/** Oda etiketi: 0 = stüdyo, 10 = 10+; İngilizce yazımı formatRooms verir (lib/format.ts) */
export const roomLabel = (n: number, t: RadarT = TR, formatRooms: (kod: string) => string | null = (kod) => kod) =>
  n === 0 ? t('studyo') : (formatRooms(n >= 10 ? '10+' : `${n}+1`) ?? '');

export const RADAR_SOURCE_LABELS: Record<'panel' | 'web' | 'lead', string> = etiketHaritasi(TALEP_RADAR, 'kaynak');

// -----------------------------------------------------------------------------------------------------------------------------
// P5-3 · Boşluk (karşılanmamış talep) ve en çok aranan ilanlar — `crm_radar_gap` çıktısı
// -----------------------------------------------------------------------------------------------------------------------------
/** Bölgede karşılanmamış talebin nedeni (M-14c): arz 0 → portföyde ilan yok; değilse ilan var ama kriterlere tam uyan yok */
export type RadarGapReason = 'no_supply' | 'no_match';
const gapReasons = (t: RadarT): Record<RadarGapReason, string> => ({ no_supply: t('arzYok'), no_match: t('uyanYok') });
export const RADAR_GAP_REASON_TEXT = gapReasons(TR);
/** İlan listesinde bastırılmış (1–4 müşteri) hücre metni */
export const RADAR_RANGE_TEXT = `1–${RADAR_K - 1}`;

export interface RadarGapRegion {
  id: number;
  name: string | null;
  /** Bölge talebi (M-03 ile aynı tekil müşteri) */
  demand: RadarCount;
  /** Bölgede tam eşleşen ilanı olmayan tekil müşteri (M-14b); {karşılanmamış, karşılanan} bölüntüsü ikincil bastırmalı */
  unmet: RadarCount;
  supply: number;
  no_supply: boolean;
  /** Yalnız karşılanmamış > 0 iken */
  reason: RadarGapReason | null;
}
export interface RadarGapListing {
  id: string;
  title: string;
  reference_no: string;
  city: string | null;
  district: string | null;
  neighborhood: string | null;
  published_at: string | null;
  /** Tam eşleşen tekil müşteri (M-15); 1–4 bastırılır */
  customers: RadarCount;
}
export interface RadarGap {
  meta: {
    as_of: string;
    today: string;
    scope: RadarScope;
    k: number;
    level: RadarLevel;
    /** Yalnız tam eşleşme sayılır (±%10 yakın eşleşme hariç) */
    match: 'exact';
    /** full: tek toplu Match çağrısı · prefilter: seçili bölgeye uyabilecek kriterler için ayrı çağrı */
    path: 'full' | 'prefilter';
    listing_limit: number;
    filters: { listing_type: RadarListingType; category: string | null; city_id: number | null; district_id: number | null };
  };
  totals: { active: RadarCount; unmet: RadarCount };
  regions: RadarGapRegion[];
  listings: RadarGapListing[];
}

/** Boşluk nedeni metni (karşılanmamış yoksa boş) */
export const gapReasonText = (r: Pick<RadarGapRegion, 'reason'>, t: RadarT = TR) => (r.reason ? gapReasons(t)[r.reason] : '');
/** İlan hücresi: bastırılmışsa "1–4", değilse sayı */
export function gapListingText(cell: RadarCount | null | undefined, locale: Locale = 'tr'): string {
  if (!cell || cell.suppressed || cell.customers === null) return RADAR_RANGE_TEXT;
  return formatNumber(cell.customers, locale);
}
/** Karşılanmamış payı (%): yalnız iki hücre de görünür ve etkin müşteri > 0 iken; aksi halde null */
export function gapShare(t: RadarGap['totals']): number | null {
  if (t.active.suppressed || t.unmet.suppressed || t.active.customers === null || t.unmet.customers === null || t.active.customers <= 0) return null;
  return Math.round((t.unmet.customers / t.active.customers) * 1000) / 10;
}
