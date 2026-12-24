import { trCevirici, type T } from '@/i18n/cekirdek';
import { ARAMA } from '@/i18n/tr/site/arama';
import { formatNumber } from '@/lib/format';

/** Fiyat aralığı etiketi: "En az X ₺", "En çok Y ₺" veya "X – Y ₺" (anlamsız "0 – ∞" yok) */
export function priceRangeLabel(min?: number, max?: number, t: T<typeof ARAMA.tr> = trCevirici(ARAMA)): string | undefined {
  const tutar = (n: number) => formatNumber(n, t.locale);
  if (min && max) return t('aralik', { enAz: tutar(min), enCok: tutar(max) });
  if (min) return t('aralikEnAz', { tutar: tutar(min) });
  if (max) return t('aralikEnCok', { tutar: tutar(max) });
  return undefined;
}
