import { formatArea } from '@/lib/format';
import type { PropertyCategory } from '@/modules/properties/constants';

interface Areas {
  category: PropertyCategory;
  grossM2: number | null;
  netM2: number | null;
}

/** İlanda alan metni: "120 m² brüt", "100 m² net"; boş olan yazılmaz. Arsada tek alan vardır, etiketsizdir */
export function areaParts(p: Areas): string[] {
  const gross = formatArea(p.grossM2);
  const net = formatArea(p.netM2);
  if (p.category === 'arsa') return gross ? [gross] : [];
  return [gross && `${gross} brüt`, net && `${net} net`].filter((x): x is string => Boolean(x));
}

/** Fiyatı görünen konut ilanında yazılmamış alanlar. Yayını engellemez; yayından önce uyarı gösterilir */
export function missingAreas(p: Areas & { price: number | null }): string[] {
  if (p.category !== 'konut' || !p.price) return [];
  return [p.grossM2 ? null : 'brüt alan', p.netM2 ? null : 'net alan'].filter((x): x is string => x !== null);
}

export function missingAreaText(missing: string[]): string {
  const text = missing.join(' ve ');
  return `${text.charAt(0).toLocaleUpperCase('tr-TR')}${text.slice(1)} yazılmamış.`;
}
