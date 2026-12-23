import NextLink from 'next/link';
import type { ComponentProps } from 'react';
import { useLocale } from '#i18n';
import { dilliYol } from '@/i18n/yol';

/**
 * Kiracı sitesinin iç bağlantısı: `next/link` + dil öneki. Yol ÖNEKSİZ yazılır; Türkçe sayfada çıktı next/link ile aynıdır.
 * Dış adres, tel:, '#', panel/API ve yasal sayfalar değişmez (dilliYol). Sunucu ve istemci bileşeninde aynı satırla kullanılır.
 */
export default function SiteLink({ href, ...props }: ComponentProps<typeof NextLink>) {
  const locale = useLocale();
  const to = typeof href === 'string' ? dilliYol(locale, href) : href.pathname ? { ...href, pathname: dilliYol(locale, href.pathname) } : href;
  return <NextLink href={to} {...props} />;
}
