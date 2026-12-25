import { hasExtra, extrasAvailable, shareRatioOk } from '@/modules/properties/listing-extras';

/** Yayından önceki tek liste için ilan satırı (veritabanı adlarıyla). Yeni sütunlar yoksa o bilgiler hiç sorulmaz */
export interface MissingInfoRow {
  category: string;
  gross_m2: number | null;
  net_m2: number | null;
  block_no: string | null;
  parcel_no: string | null;
  energy_class?: string | null;
  occupancy_permit?: string | null;
  has_encumbrance?: boolean | null;
  toilet_count?: number | null;
  share_status?: string | null;
  share_numerator?: number | null;
  share_denominator?: number | null;
  crop_info?: string | null;
  transit_distance_m?: number | null;
}

export interface MissingItem {
  key: string;
  label: string;
}

const blank = (v: unknown): boolean => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

/** O tür için boş kalan bilgiler, form sırasıyla. Yalnız hatırlatma: kaydı ve yayını durdurmaz */
export function missingInfo(row: MissingInfoRow, office: { license: boolean }): MissingItem[] {
  const c = row.category;
  const land = c === 'arsa';
  const extras = extrasAvailable(row);
  const items: [boolean, string, string][] = [
    [blank(row.gross_m2), 'gross', land ? 'alan' : 'brüt alan'],
    [!land && blank(row.net_m2), 'net', 'net alan'],
    [blank(row.block_no), 'block', 'ada no'],
    [blank(row.parcel_no), 'parcel', 'parsel no'],
    [extras && hasExtra(c, 'energy') && blank(row.energy_class), 'energy', 'enerji kimlik sınıfı'],
    [extras && hasExtra(c, 'occupancy') && blank(row.occupancy_permit), 'occupancy', 'iskân durumu'],
    [extras && hasExtra(c, 'toilet') && blank(row.toilet_count), 'toilet', 'tuvalet sayısı'],
    [extras && hasExtra(c, 'share') && blank(row.share_status), 'share', 'hisse durumu'],
    [extras && hasExtra(c, 'share') && row.share_status === 'hisseli' && !shareRatioOk(row.share_numerator, row.share_denominator), 'ratio', 'pay ve payda'],
    [extras && hasExtra(c, 'cropInfo') && blank(row.crop_info), 'crop', 'ekili / dikili ürün'],
    [extras && hasExtra(c, 'encumbrance') && blank(row.has_encumbrance), 'encumbrance', 'ipotek ya da haciz (var / yok)'],
    [extras && hasExtra(c, 'transit') && blank(row.transit_distance_m), 'transit', 'durağa mesafe'],
    [!office.license, 'license', 'yetki belgesi no (ofis bilgisi)'],
  ];
  return items.filter(([missing]) => missing).map(([, key, label]) => ({ key, label }));
}

/** "Brüt alan, ada no" */
export function missingInfoText(items: readonly Pick<MissingItem, 'label'>[]): string {
  const text = items.map((i) => i.label).join(', ');
  return `${text.charAt(0).toLocaleUpperCase('tr-TR')}${text.slice(1)}`;
}
