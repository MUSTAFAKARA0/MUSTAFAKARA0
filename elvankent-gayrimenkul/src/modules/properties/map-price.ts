import { formatListingPrice } from '@/lib/format';
import type { CurrencyCode, ListingType } from '@/modules/properties/constants';

type Priced = { price: number | null; currency: CurrencyCode; listingType: ListingType };

const SYMBOL: Record<CurrencyCode, string> = { TRY: '₺', USD: '$', EUR: '€' };

/** 0 da fiyat yok demektir (karttaki kuralın aynısı) */
const priceless = (p: Pick<Priced, 'price'>) => p.price === null || p.price <= 0;

/** Haritadaki kısa fiyat: 18.500.000 → "18,5 M ₺", 32.000 → "32 B ₺" (para birimi ilanınki) */
export function shortPrice(p: Pick<Priced, 'price' | 'currency'>): string {
  if (p.price === null || priceless(p)) return formatListingPrice(null, p.currency, 'sale');
  const n = p.price;
  const v = n >= 999_500 ? `${(n / 1_000_000).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} M` : n >= 1000 ? `${Math.round(n / 1000)} B` : String(n);
  return `${v} ${SYMBOL[p.currency]}`;
}

/**
 * Küme yazısı: "3 ilan · 4,2 M ₺'den". En düşük fiyat yalnız karşılaştırılabiliyorsa yazılır: para birimi ve satılık / kiralık
 * aynı, hepsinin fiyatı belli. Değilse yalnız sayı.
 */
export function clusterLabel(items: readonly Priced[]): string {
  const count = `${items.length} ilan`;
  const first = items[0];
  if (!first || items.some((p) => priceless(p) || p.currency !== first.currency || p.listingType !== first.listingType)) return count;
  const prices = items.map((p) => p.price as number);
  const min = Math.min(...prices);
  const suffix = min === Math.max(...prices) ? '' : first.currency === 'TRY' ? "'den" : "'dan";
  return `${count} · ${shortPrice({ price: min, currency: first.currency })}${suffix}`;
}
