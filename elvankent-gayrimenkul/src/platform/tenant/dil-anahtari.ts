/**
 * Kiracı iç anahtarında dil (saf). Proxy `/en/x` isteğini `/t/en~{kiracı}/x` iç rotasına yazar; sayfa dosyaları ortaktır,
 * ISR girdileri ayrıdır. '~' ne slug'da ne alan adında geçerlidir: gerçek bir kiracıyla çakışmaz ve dili çözmeyen rota
 * kiracıyı bulamayıp 404 verir (kapalı varsayılan). Türkçe anahtar bugünküyle aynıdır.
 */
import type { Locale } from '@/i18n/cekirdek';

/** Proxy'nin yazdığı site dili; istemcinin gönderdiği değer HER istekte ezilir. Sunucu eylemleri dili buradan okur. */
export const SITE_LOCALE_HEADER = 'x-site-locale';

export function dilAnahtari(key: string): { key: string; locale: Locale } {
  const m = /^en~(.+)$/.exec(key);
  return m ? { key: m[1], locale: 'en' } : { key, locale: 'tr' };
}

/** İç rota parçası: tr → `{kiracı}`, en → `en~{kiracı}` */
export function kiraciParcasi(key: string, locale: Locale): string {
  return `${locale === 'en' ? 'en~' : ''}${encodeURIComponent(key)}`;
}
