import { dmsans } from '@/platform/branding/fonts/dmsans';
import { geistmono } from '@/platform/branding/fonts/geistmono';
import { jakarta } from '@/platform/branding/fonts/jakarta';

/**
 * KARAYS tanıtım sayfasının (D "Gün Işığı") yazı tipleri: başlık Plus Jakarta Sans, gövde DM Sans, etiket/sayı Geist Mono.
 * Dosyalar depodadır (next/font/local, ./fonts/ui2; scripts/fonts/build-ui2-fonts.mjs üretir): build ağa bağlanmaz (K-13).
 * YALNIZCA /karay kök layout'u içe aktarır (yüzey izolasyonu: tests/unit/ui2-fonts.test.mjs). Ofis paneli, platform konsolu
 * ve kiracı siteleri kendi yazı tiplerini yüklemeye devam eder.
 */
export const karayFonts = {
  /** Kök kapsayıcıya verilecek sınıflar: üç CSS değişkeni (--font-jakarta/--font-dmsans/--font-geistmono) + gövde yazı tipi */
  className: `${jakarta.variable} ${dmsans.variable} ${geistmono.variable} ${dmsans.className}`,
  /** Gövde yazı tipi bileşik adı (platform tema CSS'ine --font-sans-face olarak verilir) */
  bodyFamily: dmsans.style.fontFamily,
} as const;
