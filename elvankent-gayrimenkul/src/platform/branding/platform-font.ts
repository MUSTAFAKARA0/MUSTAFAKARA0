import { inter } from '@/platform/branding/fonts/inter';
import { manrope } from '@/platform/branding/fonts/manrope';

/**
 * KARAYS platform yazı tipleri (APEX + SIGNATURE, 17.12.2026): başlık Manrope, gövde Inter. Yalnızca platform alanında
 * (konsol ve platform girişi) yüklenir. Dosyalar depodadır (next/font/local, ./fonts — scripts/fonts/build-ui2-fonts.mjs
 * üretir): build Google Fonts'a bağlanmaz (K-13). Önceki Poppins dosyaları depoda kalır (lisans kaydı), yüklenmez.
 */
export const platformFont = inter;
export const platformDisplayFont = manrope;
/** Kapsayıcı sınıfı: gövde Inter, başlık değişkeni Manrope */
export const platformFontClass = `${inter.className} ${inter.variable} ${manrope.variable}`;
