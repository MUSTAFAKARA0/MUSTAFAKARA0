'use client';

import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { useLocale } from '#i18n';
import { dilliYol } from '@/i18n/yol';

/** Kiracı sitesinde `useRouter`: push / replace / prefetch öneksiz yolla çağrılır, sayfanın dil öneki eklenir */
export function useSiteRouter() {
  const router = useRouter();
  const locale = useLocale();
  return useMemo(
    () => ({
      ...router,
      push: (href: string, options?: Parameters<typeof router.push>[1]) => router.push(dilliYol(locale, href), options),
      replace: (href: string, options?: Parameters<typeof router.replace>[1]) => router.replace(dilliYol(locale, href), options),
      prefetch: (href: string, options?: Parameters<typeof router.prefetch>[1]) => router.prefetch(dilliYol(locale, href), options),
    }),
    [router, locale],
  );
}
