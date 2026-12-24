/**
 * karays.com tanıtım sayfasının İngilizcesi (saf).
 *
 * TEK ANAHTAR: `KARAY_DIL=1` (yalnız sunucu ortam değişkeni; derlemede VE çalışma anında, çünkü sayfa derlemede üretilir). Tanımlı değilse
 * `/en` bugünkü gibi 404'tür; dil seçici, hreflang ve site haritasındaki İngilizce adres yoktur. Ofis sitelerinin ve panelin dilinden bağımsızdır.
 */
import type { Locale } from '@/i18n/cekirdek';

export const karayDiliAcik = (): boolean => process.env.KARAY_DIL === '1';

/** İngilizce sayfanın iç rotası (src/app/karay-en). Dışarıdan açılmaz: yalnız proxy, `/karay/en` isteğini buraya yazar */
export const KARAY_EN_IC_ROTA = '/karay-en';
/** Bu istek İngilizce tanıtım sayfası mı? `yol`: /karay altındaki yol (ayrılmış alan adında `/en` → `/karay/en`) */
export const karayEnMi = (yol: string): boolean => karayDiliAcik() && yol === '/karay/en';
/** İngilizce adresin altındaki bilinmeyen yol (`/karay/en/yok`): sayfa yoktur, 404'ü İngilizcedir */
export const karayEnAltindaMi = (yol: string): boolean => karayDiliAcik() && yol.startsWith('/karay/en/');

/** Tanıtım sayfasının iç bağlantı adresi (üst menü, logo, alt bilgi); ayrılmış alan adında da açılır */
export const karayAnaYol = (locale: Locale): string => (locale === 'en' ? '/karay/en' : '/karay');
