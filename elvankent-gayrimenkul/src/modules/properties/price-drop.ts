import { PRICE_DROP_DAYS } from '@/modules/properties/constants';

export interface PriceDropRow {
  status: string;
  published_at: string | null;
  price_dropped_at: string | null;
}

/**
 * "Fiyat düştü" rozeti ve "Önceki fiyat": yayındaki ilanda, son PRICE_DROP_DAYS gün içinde ve ilan İLK KEZ YAYINLANDIKTAN SONRA
 * düşen fiyat. Taslakta düzeltilen fiyat (ör. fazladan sıfır) ziyaretçiye hiç gösterilmemiştir; indirim gibi yazılması yanıltıcı
 * olur. Veritabanı tetikleyicisi (properties_before_write) taslaktaki değişimi de price_dropped_at'e yazdığı için burada ayrılır.
 */
export function hasPublicPriceDrop(row: PriceDropRow, price: number | null, previous: number | null, now: number): boolean {
  if (row.status !== 'published' || price === null || previous === null || price >= previous) return false;
  if (!row.price_dropped_at || !row.published_at) return false;
  const dropped = Date.parse(row.price_dropped_at);
  return dropped > Date.parse(row.published_at) && now - dropped <= PRICE_DROP_DAYS * 86_400_000;
}
