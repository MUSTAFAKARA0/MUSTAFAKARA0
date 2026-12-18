import { geistmono } from '@/platform/branding/fonts/geistmono';
import { inter } from '@/platform/branding/fonts/inter';
import { manrope } from '@/platform/branding/fonts/manrope';

/**
 * KARAYS tasarım sistemi yazı tipleri (APEX + SIGNATURE, 2027): başlık Manrope, gövde Inter (rakamlar tabular),
 * kod/kimlik Geist Mono. Dosyalar depodadır (next/font/local, ./fonts/ui2; scripts/fonts/build-ui2-fonts.mjs üretir):
 * build ağa bağlanmaz (K-13) ve yazı tipleri kendi alan adımızdan sunulur (CSP `font-src 'self'`). Lisans: SIL OFL 1.1
 * (./fonts/ui2/OFL-Manrope.txt, OFL-Inter.txt, OFL-GeistMono.txt).
 *
 * Kullanım (bir yüzey yeni yazı tiplerine geçerken, yalnız o yüzeyin KÖK layout'unda):
 *   <RootDocument fontClassName={systemFonts.variables} …>      // ya da kök kapsayıcıya systemFonts.className
 * Değişkenler: --font-apex-manrope, --font-apex-inter, --font-geistmono. Bunları `--ks-font-display|body|mono`
 * (src/styles/karays-tokens.css) okur; yüzey kendi `--font-sans-face` / `--font-display-face` eşlemesini bunlara bağlar.
 * Ofis ziyaretçi siteleri bu modülü YÜKLEMEZ (kendi tema yazı tipi paketlerini kullanır; tests/unit/ui2-fonts UF-06).
 */
export const systemFonts = {
  /** <html> için: yalnız üç CSS değişkeni */
  variables: `${manrope.variable} ${inter.variable} ${geistmono.variable}`,
  /** Kök kapsayıcı için: üç değişken + gövde yazı tipi sınıfı (Inter) */
  className: `${manrope.variable} ${inter.variable} ${geistmono.variable} ${inter.className}`,
  /** Gövde yazı tipinin bileşik adı (ör. platform tema CSS'ine --font-sans-face olarak verilir) */
  bodyFamily: inter.style.fontFamily,
  displayFamily: manrope.style.fontFamily,
} as const;
