import { trCevirici, type T } from '@/i18n/cekirdek';
import { BICIM } from '@/i18n/tr/ortak/bicim';
import { ILAN_DUZENLEYICI } from '@/i18n/tr/panel/ilan-duzenleyici';
import { formatlar } from '@/lib/format';
import type { CurrencyCode, ListingType, PropertyCategory } from '@/modules/properties/constants';

/**
 * İlan fiyatında olağan dışı değer uyarısı. YALNIZ uyarıdır: kaydı ve yayını durdurmaz, sunucuya gitmez; amaç fazladan ya da
 * eksik sıfır, kira yerine satış fiyatı ve yanlış para birimi gibi yazım hatalarını yayından önce göstermektir.
 *
 * Eşiklerin gerekçesi: bunlar piyasa verisi ya da değerleme DEĞİLDİR (sistemde böyle bir kaynak yok). Aralıklar bilerek geniş
 * tutulmuştur; sıra dışı ama gerçek ilanların (küçük tarla, lüks villa) çoğu uyarı almaz, on kat sapan bir yazım çoğunlukla
 * aralığın dışına düşer. Konutta asıl ölçü m² fiyatıdır, çünkü toplam tutar tek başına bir sıfır fazlasını çoğu zaman gizler
 * (5 milyon yerine 50 milyon). Tutarlar 2026 sonu TL düzeyine göredir ve enflasyonla gözden geçirilmelidir.
 * Dövizde kur varsayılmaz; tek, daha geniş aralık kullanılır.
 */
type Range = readonly [min: number, max: number];

const TOTAL_TRY: Record<ListingType, Record<PropertyCategory, Range>> = {
  sale: { konut: [300_000, 300_000_000], ticari: [200_000, 1_000_000_000], arsa: [20_000, 1_000_000_000], diger: [100_000, 5_000_000_000] },
  rent: { konut: [2_000, 500_000], ticari: [2_000, 5_000_000], arsa: [500, 5_000_000], diger: [2_000, 10_000_000] },
};
const TOTAL_FX: Record<ListingType, Range> = { sale: [2_000, 50_000_000], rent: [30, 250_000] };
/** Konutta TL/m² (satış; aylık kira) */
const HOME_M2_TRY: Record<ListingType, Range> = { sale: [5_000, 300_000], rent: [30, 1_500] };
/** Aynı ilanın önceki fiyatına göre: bir sıfır fazlası/eksiği on kattır; gerçek fiyat değişiklikleri bunun çok altında kalır */
const JUMP = 5;

export interface PriceCheckInput {
  price: number | null;
  currency: CurrencyCode;
  listingType: ListingType;
  category: PropertyCategory | null | undefined;
  grossM2: number | null;
  /** Düzenlemeye başlarken kayıtlı fiyat (aynı para biriminde); yoksa null */
  previous?: number | null;
}

const TR = [trCevirici(ILAN_DUZENLEYICI), trCevirici(BICIM)] as const;

/** Uyarı metni (verilen çeviricilerin dilinde); olağan görünüyorsa null */
export function unusualPrice(
  { price, currency, listingType, category, grossM2, previous }: PriceCheckInput,
  [t, bicim]: readonly [T<typeof ILAN_DUZENLEYICI.tr>, T<typeof BICIM.tr>] = TR,
): string | null {
  if (price === null || price <= 0) return null;
  const { formatListingPrice, formatNumber } = formatlar(bicim);
  const fiyat = formatListingPrice(price, currency, listingType);
  const verdict = (range: Range, value: number) => (value > range[1] ? 'yuksek' : value < range[0] ? 'dusuk' : null);

  const total = verdict(currency === 'TRY' ? TOTAL_TRY[listingType][category ?? 'diger'] : TOTAL_FX[listingType], price);
  if (total) return t(`toplam.${total}`, { fiyat });

  if (currency === 'TRY' && category === 'konut' && grossM2) {
    const m2 = price / grossM2;
    const byArea = verdict(HOME_M2_TRY[listingType], m2);
    if (byArea) return t(`m2.${byArea}`, { fiyat, alan: formatNumber(grossM2), m2: formatNumber(Math.round(m2)) });
  }

  if (previous && previous > 0 && (price >= previous * JUMP || price * JUMP <= previous)) {
    return t(price > previous ? 'onceki.yuksek' : 'onceki.dusuk', { fiyat, onceki: formatListingPrice(previous, currency, listingType) });
  }
  return null;
}
