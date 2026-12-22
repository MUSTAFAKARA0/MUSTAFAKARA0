import { PRICE_DROP_DAYS } from '@/modules/properties/constants';

export interface PriceDropRow {
  price: number | string | null;
  price_previous: number | string | null;
  currency: string;
  status: string;
  published_at: string | null;
  price_dropped_at: string | null;
  /** Yalnız veritabanı kuralı (supabase/pending/20270614000006) uygulanmışsa ve düşüş o kuralla yazılmışsa dolu */
  price_previous_currency?: string | null;
}

/** Süzgeç ön sorgusunun üst sınırı (kimlikler adreste taşınır); bir ofiste 30 günde bu kadar düşüş beklenmez, en yeniler alınır */
export const PRICE_DROP_FILTER_LIMIT = 200;

/**
 * "Fiyat düştü" rozeti ve "Önceki fiyat": yayındaki ilanda, son PRICE_DROP_DAYS gün içinde ve ilan İLK KEZ YAYINLANDIKTAN SONRA
 * düşen fiyat. Taslakta düzeltilen fiyat (ör. fazladan sıfır) ziyaretçiye hiç gösterilmemiştir; indirim gibi yazılması yanıltıcı
 * olur. Kural veritabanında da vardır (bekleyen 20270614000006); o uygulanana dek ve ondan ÖNCE yazılmış kayıtlar için burada ayrılır.
 *
 * Önceki fiyatın para birimi (price_previous_currency) kayıtlı değilse yalnız TL ilanda gösterilir: eski tetikleyici, düzenleyicinin
 * otomatik kaydıyla oluşan TL → USD geçişini (önce 4.250.000 USD, sonra 100.000 USD) düşüş sayıyordu.
 */
export function hasPublicPriceDrop(row: PriceDropRow, now: number): boolean {
  if (row.status !== 'published' || row.currency !== (row.price_previous_currency ?? 'TRY') || row.price === null || row.price_previous === null) return false;
  if (!(Number(row.price) > 0) || Number(row.price) >= Number(row.price_previous)) return false; // 0: "Fiyat için arayın"
  if (!row.price_dropped_at || !row.published_at) return false;
  const dropped = Date.parse(row.price_dropped_at);
  return dropped > Date.parse(row.published_at) && now - dropped <= PRICE_DROP_DAYS * 86_400_000;
}

/** Para birimi bilinirse düşüş gösterilebilecek satır: yalnız bunlar için price_previous_currency okunur (TL ilanda ek sorgu yok) */
export function needsDropCurrency(row: PriceDropRow, now: number): boolean {
  return row.currency !== 'TRY' && !row.price_previous_currency && hasPublicPriceDrop({ ...row, price_previous_currency: row.currency }, now);
}
