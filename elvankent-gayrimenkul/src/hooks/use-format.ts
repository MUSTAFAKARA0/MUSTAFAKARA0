import { useMemo } from 'react';
import { useT } from '#i18n';
import { BICIM } from '@/i18n/tr/ortak/bicim';
import { formatlar } from '@/lib/format';

/** Sayfa diline bağlı biçimleyiciler; adlar lib/format.ts ile aynıdır: `const { formatListingPrice } = useFormat();` */
export function useFormat() {
  const t = useT(BICIM);
  return useMemo(() => formatlar(t), [t]);
}
/** `useFormat` ile aynı; async sunucu bileşeninde (hook kuralı uyarmasın) */
export const getFormat = useFormat;
