import { PRECISION_LABELS, type LocationPrecision } from '@/modules/properties/constants';

/** İlçe ve il merkezi haritada bu ölçekte çizilir (bölge ve ilan sayfası) */
export const DISTRICT_SCALE = { radiusMeters: 3500, zoom: 12 } as const;

/**
 * "Sadece mahalle" seçiliyken mahallenin noktası yoksa veritabanı ilçe merkezini yayımlar (_public_location).
 * Burada nokta hesaplanmaz; yalnız bu durum tanınır.
 */
export function isDistrictCenter(
  precision: LocationPrecision,
  neighborhood: { latitude: number | string | null; longitude: number | string | null } | null | undefined,
): boolean {
  return precision === 'neighborhood' && (neighborhood?.latitude ?? null) === null;
}

export interface LocationDisplay {
  mode: 'pin' | 'area';
  radiusMeters: number;
  zoom: number;
  /** Kesin olmayan konumun açıklaması */
  note: string | null;
}

/** İlan konumunun haritadaki ölçeği ve yazısı (ilan sayfası ve sonuç haritası aynı kuralı kullanır) */
export function locationDisplay(p: { precision: LocationPrecision; atDistrictCenter?: boolean }): LocationDisplay {
  if (p.precision === 'exact') return { mode: 'pin', radiusMeters: 300, zoom: 15, note: null };
  if (p.precision === 'neighborhood' && p.atDistrictCenter) return { mode: 'area', ...DISTRICT_SCALE, note: 'Yaklaşık: ilçe merkezi' };
  const note = `${PRECISION_LABELS[p.precision]} gösterilmektedir.`;
  return p.precision === 'neighborhood' ? { mode: 'area', radiusMeters: 700, zoom: 14, note } : { mode: 'area', radiusMeters: 300, zoom: 15, note };
}
