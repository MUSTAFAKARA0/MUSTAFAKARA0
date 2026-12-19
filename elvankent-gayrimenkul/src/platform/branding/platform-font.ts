import { systemFonts } from '@/platform/branding/system-fonts';

/**
 * KARAYS platform alanının (konsol + platform girişi) yazı tipleri (APEX + SIGNATURE, 2027): başlık Manrope, gövde Inter
 * (rakamlar tabular). Tasarım sisteminin ortak yerel dosyaları (src/platform/branding/system-fonts.ts; next/font/local,
 * ağa bağlanmaz, K-13). Önceki kurumsal yazı tipi (Poppins) dosyaları depoda kalır; platform artık yüklemez.
 * Yalnızca platform kök layout'u ve platform giriş çerçevesi (PlatformAuthCard) kullanır.
 */
export const platformFont = {
  /** <html> için yalnız değişkenler: --ks-font-* belirteçleri <html>'de çözüldüğü için orada da tanımlı olmalı */
  variables: systemFonts.variables,
  /** Kök kapsayıcı için: üç değişken (--font-apex-manrope/-inter, --font-geistmono) + gövde yazı tipi sınıfı */
  className: systemFonts.className,
  style: { fontFamily: systemFonts.bodyFamily },
  /** Başlık yazı tipinin bileşik adı (platform tema CSS'ine --font-display-face olarak verilir) */
  displayFamily: systemFonts.displayFamily,
} as const;
