/**
 * Panel grafik hesapları (saf işlevler; birim test: tests/unit/chart-math.test.mjs). Değer uydurulmaz:
 * - Seri toplamı: sunucudaki gerçek dönem değeri verilirse o gösterilir; `null` verilirse seri toplanamaz (ör. tekil
 *   ziyaretçi: günlük tekillerin toplamı dönem tekilinden büyüktür) ve toplam gösterilmez; verilmezse seri toplanabilir
 *   sayılır (görüntülenme, talep) ve günlük değerler toplanır.
 * - Pay (%): yalnız gerçek paydaya göre (dönem toplamı ya da listenin TAMAMI); kısmi listenin (ilk N) toplamı payda olmaz.
 */
import type { Locale } from '@/i18n/cekirdek';
export interface SeriesPoint {
  label: string;
  value: number;
}

export function seriesTotal(points: readonly SeriesPoint[], total: number | null | undefined): number | null {
  if (total === null) return null;
  if (typeof total === 'number') return Number.isFinite(total) ? total : null;
  return points.reduce((a, p) => a + (Number.isFinite(p.value) ? p.value : 0), 0);
}

export function shareText(value: number, denominator: number | null | undefined, locale: Locale = 'tr'): string | null {
  if (!denominator || !Number.isFinite(denominator) || denominator <= 0 || !Number.isFinite(value)) return null;
  const oran = Math.round((value / denominator) * 100);
  return locale === 'tr' ? `%${oran}` : `${oran}%`;
}
