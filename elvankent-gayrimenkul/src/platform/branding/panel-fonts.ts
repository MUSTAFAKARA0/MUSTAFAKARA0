import { dmsans } from '@/platform/branding/fonts/dmsans';
import { geistmono } from '@/platform/branding/fonts/geistmono';
import { jakarta } from '@/platform/branding/fonts/jakarta';

/**
 * Ofis paneli yazı tipleri (KARAYS 2.0, PR-3): başlık Plus Jakarta Sans, gövde DM Sans, sayı/etiket Geist Mono.
 * KARAY sayfasıyla aynı yerel dosyalar (next/font/local, ./fonts/ui2; ağa bağlanmaz, K-13); ayrı bir paket çoğaltılmaz.
 * YALNIZCA ofis paneli kök layout'u (src/app/admin/layout.tsx) içe aktarır; platform ve kiracı kökleri yüklemez.
 * Ofis paneli CSS'i (panel.css) bu değişkenleri --font-sans-face/--font-display-face/--font-mono'ya bağlar.
 */
export const panelFonts = {
  /** <html> sınıfları: üç CSS değişkeni (--font-jakarta/--font-dmsans/--font-geistmono) */
  variables: `${jakarta.variable} ${dmsans.variable} ${geistmono.variable}`,
} as const;
