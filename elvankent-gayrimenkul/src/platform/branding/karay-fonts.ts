import { geistmono } from '@/platform/branding/fonts/geistmono';
import { inter } from '@/platform/branding/fonts/inter';
import { manrope } from '@/platform/branding/fonts/manrope';

/**
 * KARAYS tanıtım sayfasının yazı tipleri (APEX + SIGNATURE, 2027): başlık Manrope, gövde Inter (rakamlar tabular), kod/adres Geist Mono.
 * Dosyalar depodadır (next/font/local, ./fonts/ui2; scripts/fonts/build-ui2-fonts.mjs üretir): build ağa bağlanmaz (K-13).
 * YALNIZCA /karay kök layout'u içe aktarır (yüzey izolasyonu: tests/unit/ui2-fonts.test.mjs). Ofis paneli, platform konsolu
 * ve kiracı siteleri kendi yazı tiplerini yüklemeye devam eder.
 */
export const karayFonts = {
  /** Kök kapsayıcıya verilecek sınıflar: üç CSS değişkeni (--font-apex-manrope/--font-apex-inter/--font-geistmono) + gövde yazı tipi */
  className: `${manrope.variable} ${inter.variable} ${geistmono.variable} ${inter.className}`,
  /** Gövde yazı tipi bileşik adı (platform tema CSS'ine --font-sans-face olarak verilir) */
  bodyFamily: inter.style.fontFamily,
} as const;
