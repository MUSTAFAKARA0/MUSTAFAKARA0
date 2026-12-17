import { systemFonts } from '@/platform/branding/system-fonts';

/**
 * Ofis paneli yazı tipleri (APEX + SIGNATURE, 2027): başlık Manrope, gövde Inter (rakamlar tabular), kimlik/kod Geist Mono.
 * Tasarım sisteminin ortak yerel dosyaları (src/platform/branding/system-fonts.ts; next/font/local, ağa bağlanmaz, K-13).
 * YALNIZCA ofis paneli kök layout'u (src/app/admin/layout.tsx) içe aktarır; platform ve kiracı kökleri yüklemez.
 * Ofis paneli CSS'i (panel.css) bu değişkenleri --font-sans-face/--font-display-face/--font-mono'ya bağlar.
 */
export const panelFonts = {
  /** <html> sınıfları: üç CSS değişkeni (--font-apex-manrope/--font-apex-inter/--font-geistmono) */
  variables: systemFonts.variables,
} as const;
