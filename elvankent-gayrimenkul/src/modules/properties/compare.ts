import { formatArea, formatFee, formatListingPrice, formatPrice, yesNo } from '@/lib/format';
import { DEED_STATUS_LABELS, floorLabel, HEATING_LABELS, PARKING_LABELS } from '@/modules/properties/constants';
import { extraRows } from '@/modules/properties/listing-extras';
import type { PropertyDetail } from '@/modules/properties/types';

/** Karşılaştırma tablosunun satırları ve vurgu kuralı (saf; ekran: components/property/compare-view.tsx) */
export interface CompareRow {
  label: string;
  value: (p: PropertyDetail) => string | null;
  /** En iyi değeri vurgula (en düşük fiyat, en geniş alan...) */
  best?: 'min' | 'max';
  /** Para tutarı: para birimi ya da ilan türü farklı ilanlarda kıyaslanmaz (kur çevrilmez) */
  money?: true;
  numeric?: (p: PropertyDetail) => number | null;
}

/** İlan detayındaki isteğe bağlı bilgi satırı (türüne uymayan ya da boş bilgi yazılmaz) */
const extra = (source: string, label = source): CompareRow => ({
  label,
  value: (p) => Object.values(extraRows(p)).flat().find(([name]) => name === source)?.[1] ?? null,
});

export const COMPARE_ROWS: CompareRow[] = [
  { label: 'Fiyat', value: (p) => formatListingPrice(p.price, p.currency, p.listingType), best: 'min', money: true, numeric: (p) => p.price },
  {
    label: 'm² fiyatı',
    value: (p) => (p.price && p.grossM2 && p.listingType === 'sale' ? formatPrice(Math.round(p.price / p.grossM2), p.currency) : null),
    best: 'min',
    money: true,
    numeric: (p) => (p.price && p.grossM2 && p.listingType === 'sale' ? p.price / p.grossM2 : null),
  },
  { label: 'Brüt alan', value: (p) => formatArea(p.grossM2), best: 'max', numeric: (p) => p.grossM2 },
  { label: 'Net alan', value: (p) => formatArea(p.netM2), best: 'max', numeric: (p) => p.netM2 },
  { label: 'Oda', value: (p) => p.roomsLabel },
  { label: 'Banyo', value: (p) => (p.bathroomCount ? String(p.bathroomCount) : null) },
  { label: 'Kat', value: (p) => floorLabel(p.floor, p.totalFloors) },
  {
    label: 'Bina yaşı',
    value: (p) => (p.buildingAge === null ? null : p.buildingAge === 0 ? 'Sıfır' : String(p.buildingAge)),
    best: 'min',
    numeric: (p) => p.buildingAge,
  },
  { label: 'Isıtma', value: (p) => (p.heating ? (HEATING_LABELS[p.heating] ?? p.heating) : null) },
  { label: 'Otopark', value: (p) => (p.parking ? (PARKING_LABELS[p.parking] ?? p.parking) : null) },
  { label: 'Asansör', value: (p) => yesNo(p.hasElevator) },
  { label: 'Eşyalı', value: (p) => yesNo(p.isFurnished) },
  { label: 'Site içinde', value: (p) => yesNo(p.inComplex) },
  { label: 'Krediye uygun', value: (p) => (p.listingType === 'sale' ? yesNo(p.creditEligible) : null) },
  { label: 'Tapu', value: (p) => (p.deedStatus ? (DEED_STATUS_LABELS[p.deedStatus] ?? p.deedStatus) : null) },
  extra('Hisse durumu'),
  extra('İskân (yapı kullanma izni)', 'İskân'),
  extra('Enerji kimlik sınıfı'),
  { label: 'Aidat', value: (p) => (p.dues ? formatFee(p.dues, p.duesCurrency) : null) },
  { label: 'Konum', value: (p) => [p.neighborhoodName, p.districtName].filter(Boolean).join(', ') || null },
  { label: 'Özellikler', value: (p) => p.features.map((f) => f.label).join(', ') || null },
];

/** Vurgulanacak sütun; kıyas anlamlı değilse ya da en iyi değer birden çok ilandaysa null */
export function bestIndex(items: PropertyDetail[], row: CompareRow): number | null {
  if (!row.best || !row.numeric || items.length < 2) return null;
  if (row.money && items.some((p) => p.currency !== items[0].currency || p.listingType !== items[0].listingType)) return null;
  const values = items.map((p) => row.numeric?.(p) ?? null);
  const valid = values.filter((v): v is number => v !== null);
  if (valid.length < 2) return null;
  const target = row.best === 'min' ? Math.min(...valid) : Math.max(...valid);
  const idx = values.indexOf(target);
  return values.filter((v) => v === target).length === 1 ? idx : null;
}
