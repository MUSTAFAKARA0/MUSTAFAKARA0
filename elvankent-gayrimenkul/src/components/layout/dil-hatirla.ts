import type { Locale } from '@/i18n/cekirdek';
import { dildekiYol, YASAL_YOLLAR } from '@/i18n/yol';

/** Kayıtlı dil İngilizceyken dışarıdan Türkçe adresle girildiyse geçilecek adres; açıkça açılan /en adresi değiştirilmez */
export function kayitliDileGecis(o: { kayit: string | null; locale: Locale; diller: readonly Locale[]; path: string; referrer: string; origin: string; gezinme?: string }): string | null {
  if (o.kayit !== 'en' || o.locale !== 'tr' || !o.diller.includes('en')) return null;
  if (o.gezinme === 'back_forward' || o.referrer === o.origin || o.referrer.startsWith(`${o.origin}/`)) return null;
  // Sunum bağlantısı (anahtar taşınır) ve resmî Türkçe metin olduğu gibi açılır
  if (o.path === '/s' || o.path.startsWith('/koleksiyon') || (YASAL_YOLLAR as readonly string[]).includes(o.path)) return null;
  return dildekiYol('en', o.path);
}
