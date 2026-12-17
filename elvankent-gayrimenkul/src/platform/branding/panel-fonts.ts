import { geistmono } from '@/platform/branding/fonts/geistmono';
import { inter } from '@/platform/branding/fonts/inter';
import { manrope } from '@/platform/branding/fonts/manrope';

/**
 * Ofis paneli yazı tipleri (APEX + SIGNATURE, 2027): başlık Manrope, gövde Inter (rakamlar tabular), kod/kimlik Geist Mono.
 * KARAY sayfasıyla aynı yerel dosyalar (next/font/local, ./fonts/ui2; ağa bağlanmaz, K-13); ayrı bir paket çoğaltılmaz.
 * YALNIZCA ofis paneli kök layout'u (src/app/admin/layout.tsx) içe aktarır; platform ve kiracı kökleri yüklemez.
 * Ofis paneli CSS'i (panel.css) bu değişkenleri --font-sans-face/--font-display-face/--font-mono'ya bağlar.
 */
export const panelFonts = {
  /** <html> sınıfları: üç CSS değişkeni (--font-apex-manrope/--font-apex-inter/--font-geistmono) */
  variables: `${manrope.variable} ${inter.variable} ${geistmono.variable}`,
} as const;
