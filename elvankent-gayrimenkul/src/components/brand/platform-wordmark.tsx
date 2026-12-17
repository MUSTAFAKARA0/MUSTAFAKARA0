import Image from 'next/image';
import { PLATFORM_BRAND } from '@/platform/branding/platform-brand';
import logo from '@/platform/branding/assets/karays-logo-yatay.webp';
import logoWhite from '@/platform/branding/assets/karays-logo-yatay-beyaz.webp';
import { cx } from '@/lib/cx';

/**
 * KARAYS yatay logosu (amblem + "karays" yazısı; 01_LOGOLAR/karays-logo-yatay.webp, 2093 × 681).
 * Dosya yeniden çizilmez, oranı ve renkleri değiştirilmez; next/image yalnızca ekrana uygun boyutta sunar.
 *   height: logonun yüksekliği (genişlik orandan hesaplanır; dar alanda oranı korunarak küçülür)
 *   tone: zemin. Açık zeminde (light) özgün logo; koyu zeminde (dark) aynı logonun yazısı beyaz sürümü
 *         (karays-logo-yatay-beyaz.webp: amblem ve mavi vurgu aynı, yalnız lacivert yazı beyaz). Plaka/çerçeve yok.
 * Kiracı (emlak ofisi) logosu burada ASLA kullanılmaz.
 */
export function PlatformWordmark({ tone = 'light', height = 36, className }: { tone?: 'dark' | 'light'; height?: number; className?: string }) {
  const src = tone === 'dark' ? logoWhite : logo;
  const width = Math.round((height * src.width) / src.height);
  return (
    <Image
      src={src}
      alt={PLATFORM_BRAND.name}
      width={width}
      height={height}
      sizes={`${width}px`}
      loading="eager"
      data-platform-brand="logo"
      data-tone={tone}
      className={cx('block h-auto max-w-full shrink-0', className)}
      style={{ width }}
    />
  );
}
