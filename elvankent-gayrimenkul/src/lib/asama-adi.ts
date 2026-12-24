import { trCevirici, type T } from '@/i18n/cekirdek';
import { ASAMA } from '@/i18n/tr/panel/asama';

const HAZIR: Record<string, string> = ASAMA.tr;

/**
 * Satış aşamasının ekrandaki adı. Ad veritabanındadır ve değişmez; yalnız ofisin hiç değiştirmediği hazır aşamalar başka dilde
 * o dilin karşılığıyla gösterilir. Ofisin kendi verdiği ad her dilde olduğu gibi kalır.
 */
export function asamaAdi(s: { name: string; systemKey: string | null }, t: T<typeof ASAMA.tr> = trCevirici(ASAMA)): string {
  const anahtar = `asama.${s.systemKey}`;
  return t.locale !== 'tr' && HAZIR[anahtar] === s.name ? t(anahtar as keyof typeof ASAMA.tr) : s.name;
}
