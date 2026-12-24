import type { Locale } from '@/i18n/cekirdek';
import { dildekiYol } from '@/i18n/yol';

/**
 * Sunum sayfasının adresi, anahtarın geleceği yere kadar: Türkçe "/s#", İngilizce "/en/s#". Dil yalnız adrestedir (kayıtta tutulmaz);
 * aynı anahtar iki adreste de çalışır. Sayfa, randevu formu, tepkiler ve iletiler adresin dilindedir.
 */
export const sunumYolu = (dil: Locale): string => `${dildekiYol(dil, '/s')}#`;
