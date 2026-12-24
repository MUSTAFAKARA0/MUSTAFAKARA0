import { etiketHaritasi, etiketSecenekleri, trCevirici, type T } from '@/i18n/cekirdek';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import type { Enums } from '@/types/supabase';

/*
 * Etiketler sözlükten gelir (i18n/tr/taksonomi/ilan.ts); buradaki sabitler Türkçesidir. Başka dil, bileşende:
 *   const t = useT(ILAN); etiketHaritasi(ILAN, 'durum', t)[status] · etiketSecenekleri(ILAN, 'isitma', t)
 */
type IlanT = T<typeof ILAN.tr>;

export type ListingType = Enums<'listing_type'>;
export type PropertyCategory = Enums<'property_category'>;
export type ListingStatus = Enums<'listing_status'>;
export type CurrencyCode = Enums<'currency_code'>;
export type LocationPrecision = Enums<'location_precision'>;

export const LISTING_TYPE_LABELS: Record<ListingType, string> = /* @__PURE__ */ etiketHaritasi(ILAN, 'tur');
export const LISTING_TYPE_TO_SLUG: Record<ListingType, string> = { sale: 'satilik', rent: 'kiralik' };
export const LISTING_TYPE_SLUGS: Record<string, ListingType> = { satilik: 'sale', kiralik: 'rent' };

export const CATEGORY_LABELS: Record<PropertyCategory, string> = /* @__PURE__ */ etiketHaritasi(ILAN, 'kategori');
export const CATEGORY_SLUGS: Record<string, PropertyCategory> = { konut: 'konut', ticari: 'ticari', arsa: 'arsa', diger: 'diger' };

export const STATUS_LABELS: Record<ListingStatus, string> = /* @__PURE__ */ etiketHaritasi(ILAN, 'durum');

/** Veritabanı tetikleyicisindeki (properties_before_write) geçiş kurallarının aynısı */
export const STATUS_TRANSITIONS: Record<ListingStatus, readonly ListingStatus[]> = {
  draft: ['pending', 'published', 'archived'],
  pending: ['draft', 'published', 'archived'],
  published: ['draft', 'pending', 'sold', 'rented', 'archived'],
  sold: ['published', 'archived'],
  rented: ['published', 'archived'],
  archived: ['draft', 'published'],
};

export function allowedTransitions(status: ListingStatus, listingType: ListingType): ListingStatus[] {
  return STATUS_TRANSITIONS[status].filter(
    (s) => !(s === 'sold' && listingType !== 'sale') && !(s === 'rented' && listingType !== 'rent'),
  );
}

/** Herkese açık sitede görünen durumlar */
export const PUBLIC_STATUSES: readonly ListingStatus[] = ['published', 'sold', 'rented'];

export const CURRENCY_LABELS: Record<CurrencyCode, string> = { TRY: '₺ TL', USD: '$ USD', EUR: '€ EUR' };

export const PRECISION_LABELS: Record<LocationPrecision, string> = /* @__PURE__ */ etiketHaritasi(ILAN, 'hassasiyet');

export const FEATURE_GROUP_LABELS: Record<string, string> = /* @__PURE__ */ etiketHaritasi(ILAN, 'ozellikGrubu');

type Option = { value: string; label: string };

export const HEATING_OPTIONS: Option[] = /* @__PURE__ */ etiketSecenekleri(ILAN, 'isitma');

export const PARKING_OPTIONS: Option[] = /* @__PURE__ */ etiketSecenekleri(ILAN, 'otopark');

export const DEED_STATUS_OPTIONS: Option[] = /* @__PURE__ */ etiketSecenekleri(ILAN, 'tapu');

export const USAGE_STATUS_OPTIONS: Option[] = /* @__PURE__ */ etiketSecenekleri(ILAN, 'kullanim');

export const ZONING_OPTIONS: Option[] = /* @__PURE__ */ etiketSecenekleri(ILAN, 'imar');

export const FACADE_OPTIONS: Option[] = /* @__PURE__ */ etiketSecenekleri(ILAN, 'cephe');

export const VIEW_OPTIONS: Option[] = /* @__PURE__ */ etiketSecenekleri(ILAN, 'manzara');

/** Özel katlar, sonra 1–40 */
export const floorOptions = (t: IlanT = trCevirici(ILAN)): Option[] => [
  ...etiketSecenekleri(ILAN, 'kat', t),
  ...Array.from({ length: 40 }, (_, i) => ({ value: String(i + 1), label: t('katNo', { no: i + 1 }) })),
];
export const FLOOR_OPTIONS: Option[] = /* @__PURE__ */ floorOptions();

/** Kat filtresi (floor_index üzerinden) */
export const FLOOR_FILTER_OPTIONS: Option[] = /* @__PURE__ */ etiketSecenekleri(ILAN, 'katSuzgeci');

export const ROOM_FILTER_OPTIONS = ['1+0', '1+1', '2+1', '3+1', '4+1', '5+'] as const;
export type RoomFilter = (typeof ROOM_FILTER_OPTIONS)[number];

export const SORT_OPTIONS = /* @__PURE__ */ etiketSecenekleri(ILAN, 'siralama');
export type SortValue = (typeof SORT_OPTIONS)[number]['value'];

export const PAGE_SIZE = 12;
/** "Yeni" rozeti ve filtresi (gün) */
export const NEW_LISTING_DAYS = 14;
/** "Fiyat düştü" rozeti ve filtresi (gün) */
export const PRICE_DROP_DAYS = 30;

function labelMap(options: Option[]): Record<string, string> {
  return Object.fromEntries(options.map((o) => [o.value, o.label]));
}

export const HEATING_LABELS = /* @__PURE__ */ labelMap(HEATING_OPTIONS);
export const PARKING_LABELS = /* @__PURE__ */ labelMap(PARKING_OPTIONS);
export const DEED_STATUS_LABELS = /* @__PURE__ */ labelMap(DEED_STATUS_OPTIONS);
export const USAGE_STATUS_LABELS = /* @__PURE__ */ labelMap(USAGE_STATUS_OPTIONS);
export const ZONING_LABELS = /* @__PURE__ */ labelMap(ZONING_OPTIONS);
export const FACADE_LABELS = /* @__PURE__ */ labelMap(FACADE_OPTIONS);
export const VIEW_LABELS = /* @__PURE__ */ labelMap(VIEW_OPTIONS);
export const FLOOR_LABELS = /* @__PURE__ */ labelMap(FLOOR_OPTIONS);

export function floorLabel(floor: string | null | undefined, totalFloors?: number | null, t: IlanT = trCevirici(ILAN)): string | null {
  if (!floor) return null;
  const label = (t.locale === 'tr' ? FLOOR_LABELS : labelMap(floorOptions(t)))[floor] ?? floor;
  return totalFloors ? t('katVeToplam', { kat: label, toplam: totalFloors }) : label;
}

export function roomsLabel(rooms: number | null | undefined, living: number | null | undefined): string | null {
  if (rooms === null || rooms === undefined) return null;
  return `${rooms}+${living ?? 0}`;
}
