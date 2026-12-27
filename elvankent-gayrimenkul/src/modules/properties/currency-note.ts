import { formatNumber } from '@/lib/format';

/** Fiyat süzgeci açıkken, yalnız para birimi yüzünden listeye girmeyen dövizli ilanların notu (ofis sitesi ve panel) */
export function foreignCurrencyNote(count: number): string | null {
  return count > 0 ? `Fiyat filtresi yalnız ₺ ilanları gösterir. Dövizli ${formatNumber(count)} ilan sonuçlara girmedi.` : null;
}
