import type { Metadata } from 'next';
import KarayLayout, { generateMetadata as karayMetadata, viewport } from '@/app/karay/layout';
import { setLocale } from '@/i18n/sunucu';

/**
 * karays.com'un İngilizcesi: Türkçe sayfanın AYNI bileşenleri, dil İngilizce. Ayrı kök düzendir (<html lang="en">); istekten dil okunmaz,
 * sayfa durağan kalır. Yalnız KARAY_DIL=1 iken proxy tarafından açılır (i18n/karay-dil.ts).
 */
export { viewport };

export async function generateMetadata(): Promise<Metadata> {
  setLocale('en');
  return karayMetadata();
}

export default async function KarayEnLayout({ children }: { children: React.ReactNode }) {
  setLocale('en');
  return KarayLayout({ children });
}
