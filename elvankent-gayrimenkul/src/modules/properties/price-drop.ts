import { PRICE_DROP_DAYS } from '@/modules/properties/constants';

export interface PriceDropRow {
  price: number | string | null;
  price_previous: number | string | null;
  currency: string;
  status: string;
  published_at: string | null;
  price_dropped_at: string | null;
}

/** Süzgeç ön sorgusunun üst sınırı (kimlikler adreste taşınır); bir ofiste 30 günde bu kadar düşüş beklenmez, en yeniler alınır */
export const PRICE_DROP_FILTER_LIMIT = 200;

/**
 * "Fiyat düştü" rozeti ve "Önceki fiyat": yayındaki ilanda, son PRICE_DROP_DAYS gün içinde ve ilan İLK KEZ YAYINLANDIKTAN SONRA
 * düşen fiyat. Taslakta düzeltilen fiyat (ör. fazladan sıfır) ziyaretçiye hiç gösterilmemiştir; indirim gibi yazılması yanıltıcı
 * olur. Veritabanı tetikleyicisi (properties_before_write) taslaktaki değişimi de price_dropped_at'e yazdığı için burada ayrılır.
 *
 * Yalnız TL ilanlar: price_previous'ın para birimi saklanmaz. Düzenleyici otomatik kaydettiği için TL → USD geçişinde önce
 * 4.250.000 USD, sonra 100.000 USD yazılır ve tetikleyici bunu düşüş sayar; dövizli ilanda önceki fiyat bu yüzden gösterilmez.
 */
export function hasPublicPriceDrop(row: PriceDropRow, now: number): boolean {
  if (row.status !== 'published' || row.currency !== 'TRY' || row.price === null || row.price_previous === null) return false;
  if (Number(row.price) >= Number(row.price_previous)) return false;
  if (!row.price_dropped_at || !row.published_at) return false;
  const dropped = Date.parse(row.price_dropped_at);
  return dropped > Date.parse(row.published_at) && now - dropped <= PRICE_DROP_DAYS * 86_400_000;
}
