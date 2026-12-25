import { formatNumber } from '@/lib/format';
import {
  ENERGY_LABELS,
  OCCUPANCY_LABELS,
  SHARE_LABELS,
  type PropertyCategory,
} from '@/modules/properties/constants';

/**
 * İsteğe bağlı ilan bilgileri (bekleyen geçiş 20270620000001): hangi türde hangi alan, sitede ve broşürde hangi satır. Geçiş
 * uygulanmadan sütunlar yoktur: alanlar panelde çıkmaz, satır oluşmaz.
 */
export type ExtraField = 'energy' | 'occupancy' | 'toilet' | 'share' | 'cropInfo' | 'encumbrance' | 'transit';

export const EXTRA_FIELDS: Record<PropertyCategory, readonly ExtraField[]> = {
  konut: ['energy', 'occupancy', 'toilet', 'encumbrance', 'transit'],
  ticari: ['energy', 'occupancy', 'toilet', 'encumbrance', 'transit'],
  arsa: ['share', 'cropInfo', 'encumbrance', 'transit'],
  diger: ['energy', 'occupancy', 'encumbrance', 'transit'],
};

export const LISTING_EXTRA_COLUMNS = [
  'energy_class', 'occupancy_permit', 'has_encumbrance', 'toilet_count', 'share_status', 'share_numerator', 'share_denominator', 'crop_info', 'transit_distance_m',
] as const;

export const hasExtra = (category: string, field: ExtraField): boolean => (EXTRA_FIELDS[category as PropertyCategory] ?? []).includes(field);

/** Sütunlar bu veritabanında var mı ('*' ile okunan satıra bakar) */
export const extrasAvailable = (row: object): boolean => 'energy_class' in row;

export interface ListingExtras {
  energyClass: string | null;
  occupancyPermit: string | null;
  hasEncumbrance: boolean | null;
  toiletCount: number | null;
  shareStatus: string | null;
  shareNumerator: number | null;
  shareDenominator: number | null;
  cropInfo: string | null;
  transitDistanceM: number | null;
}

/** Pay ve payda birlikte ve tutarlı mı (pay paydayı aşamaz) */
export const shareRatioOk = (numerator: number | null | undefined, denominator: number | null | undefined): boolean => Boolean(numerator && denominator && numerator <= denominator);

export type ExtraRow = [string, string | null];

/** İlan sayfası ve broşür satırları; boş ya da o türle ilgisiz bilgi null döner */
export function extraRows(p: ListingExtras & { category: PropertyCategory }): Record<'building' | 'land' | 'deed' | 'place', ExtraRow[]> {
  const show = (field: ExtraField, value: string | null): string | null => (hasExtra(p.category, field) ? value : null);
  const share = p.shareStatus ? (SHARE_LABELS[p.shareStatus] ?? p.shareStatus) : null;
  const ratio = p.shareStatus === 'hisseli' && shareRatioOk(p.shareNumerator, p.shareDenominator) ? ` (${formatNumber(p.shareNumerator as number)}/${formatNumber(p.shareDenominator as number)})` : '';
  return {
    building: [
      ['Enerji kimlik sınıfı', show('energy', p.energyClass ? (ENERGY_LABELS[p.energyClass] ?? p.energyClass) : null)],
      ['İskân (yapı kullanma izni)', show('occupancy', p.occupancyPermit ? (OCCUPANCY_LABELS[p.occupancyPermit] ?? p.occupancyPermit) : null)],
      ['Tuvalet', show('toilet', p.toiletCount === null ? null : p.toiletCount === 0 ? 'Yok' : String(p.toiletCount))],
    ],
    land: [
      ['Hisse durumu', show('share', share && `${share}${ratio}`)],
      ['Ekili / dikili ürün', show('cropInfo', p.cropInfo)],
    ],
    deed: [['İpotek ya da haciz', show('encumbrance', p.hasEncumbrance === null ? null : p.hasEncumbrance ? 'Var' : 'Yok')]],
    place: [['Durağa mesafe', show('transit', p.transitDistanceM === null ? null : p.transitDistanceM === 0 ? 'Durağın yanında' : `Yaklaşık ${formatNumber(p.transitDistanceM)} m`)]],
  };
}
