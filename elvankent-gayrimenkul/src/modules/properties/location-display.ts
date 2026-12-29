import { PRECISION_LABELS, type LocationPrecision } from '@/modules/properties/constants';

/** İlçe ve il merkezi haritada bu ölçekte çizilir (bölge ve ilan sayfası) */
export const DISTRICT_SCALE = { radiusMeters: 3500, zoom: 12 } as const;

type PlaceCoords = { latitude: number | string | null; longitude: number | string | null } | null | undefined;

/**
 * "Sadece mahalle" seçiliyken mahallenin noktası yoksa veritabanı ilçe merkezini yayımlar (_public_location).
 * Burada nokta hesaplanmaz; yalnız bu durum tanınır.
 */
export function isDistrictCenter(precision: LocationPrecision, neighborhood: PlaceCoords): boolean {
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

/** Haritada gösterilen yerin düzeyi. İlçe ve il yalnız merkezdir, ilanın kendisi değil */
export type PlaceLevel = LocationPrecision | 'district' | 'city';

export interface ListingPlace {
  lat: number;
  lng: number;
  level: PlaceLevel;
}

function coords(p: PlaceCoords): { lat: number; lng: number } | null {
  if (!p || p.latitude === null || p.longitude === null) return null;
  const [lat, lng] = [Number(p.latitude), Number(p.longitude)];
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

/**
 * İlanın haritadaki yeri. Yayın noktası (public_latitude / public_longitude) varsa odur; yoksa herkese açık yer
 * tablolarından mahallenin noktası, ilçe merkezi, il merkezi (bu sırayla). Gerçek nokta (property_locations) hiç okunmaz.
 * Yedek yer hiçbir zaman 'exact' ya da 'approximate' olmaz: "Tam konum" seçilip nokta girilmemişse iğne çıkmaz.
 */
export function listingPlace(p: {
  latitude: number | string | null;
  longitude: number | string | null;
  precision: LocationPrecision;
  neighborhood?: PlaceCoords;
  district?: PlaceCoords;
  city?: PlaceCoords;
}): ListingPlace | null {
  const own = coords(p);
  if (own) return { ...own, level: isDistrictCenter(p.precision, p.neighborhood) ? 'district' : p.precision };
  for (const level of ['neighborhood', 'district', 'city'] as const) {
    const point = coords(p[level]);
    if (point) return { ...point, level };
  }
  return null;
}

/** Sonuç haritası noktasının düzeyi (getMapPoints) */
export function placeLevelOf(p: { precision: LocationPrecision; atDistrictCenter?: boolean; atCityCenter?: boolean }): PlaceLevel {
  return p.atCityCenter ? 'city' : p.atDistrictCenter ? 'district' : p.precision;
}

export interface PlaceDisplay {
  mode: 'pin' | 'area';
  radiusMeters: number;
  zoom: number;
  /** Kısa rozet */
  badge: string;
  /** Neyin gösterildiğini anlatan tek cümle */
  explain: string;
}

const scale = (p: Parameters<typeof locationDisplay>[0]) => {
  const { mode, radiusMeters, zoom } = locationDisplay(p);
  return { mode, radiusMeters, zoom };
};

const PLACE_DISPLAY: Record<PlaceLevel, PlaceDisplay> = {
  exact: { ...scale({ precision: 'exact' }), badge: 'Kesin konum', explain: 'İşaret, ilanın bulunduğu noktayı gösterir.' },
  approximate: { ...scale({ precision: 'approximate' }), badge: 'Yaklaşık konum', explain: 'Kesin adres paylaşılmıyor. Daire, ilanın bulunduğu çevreyi gösterir.' },
  neighborhood: { ...scale({ precision: 'neighborhood' }), badge: 'Yaklaşık: mahalle', explain: 'Kesin adres paylaşılmıyor. Daire mahallenin merkezini gösterir; ilan dairenin dışında olabilir.' },
  district: { ...scale({ precision: 'neighborhood', atDistrictCenter: true }), badge: 'Yaklaşık: ilçe merkezi', explain: 'Kesin adres paylaşılmıyor. Daire ilçe merkezini gösterir, ilanın yeri değildir.' },
  city: { mode: 'area', radiusMeters: 9000, zoom: 10, badge: 'Yaklaşık: il merkezi', explain: 'Kesin adres paylaşılmıyor. Daire il merkezini gösterir, ilanın yeri değildir.' },
};

export function placeDisplay(level: PlaceLevel): PlaceDisplay {
  return PLACE_DISPLAY[level];
}

/**
 * Dış harita bağlantısı (yeni sekme; ziyaretçi basmadan hiçbir istek gitmez). Kesin konum noktayla açılır. Öteki düzeylerde
 * bağlantıya KOORDİNAT YAZILMAZ: yaklaşık nokta dış haritada tam adres gibi görünen yanlış bir iğne olurdu; yalnız ad aranır.
 */
export function externalMapLink(p: { place: ListingPlace | null; neighborhoodName: string | null; districtName: string; cityName: string }): { href: string; label: string } | null {
  const url = (query: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  if (p.place?.level === 'exact') return { href: url(`${p.place.lat},${p.place.lng}`), label: "Google Haritalar'da aç" };
  const names = [p.neighborhoodName, p.districtName, p.cityName].filter(Boolean).join(', ');
  if (!names) return null;
  return { href: url(names), label: `Google Haritalar'da ${p.neighborhoodName ? 'mahalleyi' : p.districtName ? 'ilçeyi' : 'ili'} ara` };
}

/** Haritanın GERÇEKTEN gösterdiği yerin adı: ilçe merkezi gösteriliyorsa mahalle adı yazılmaz */
export function placeTitle(p: { place: ListingPlace | null; neighborhoodName: string | null; districtName: string; cityName: string }): string {
  if (p.place?.level === 'city') return `${p.cityName} il merkezi`;
  if (p.place?.level === 'district') return `${p.districtName} ilçe merkezi`;
  return p.neighborhoodName ?? (p.districtName || p.cityName);
}
