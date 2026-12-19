/**
 * İstanbul günü yardımcıları (abonelik dönem sonu ST ve elle dönem uzatma PX ortak; inceleme D-3). Konsolda gün İstanbul
 * günü olarak seçilir ve o günün sonu (UTC+3; Türkiye 2016'dan beri yaz saati uygulamaz) kaydedilir. Saat dilimi düzeltmesi
 * yalnız burada yapılır.
 */

export const ISTANBUL_TZ = 'Europe/Istanbul';
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Anın İstanbul günü, YYYY-MM-DD */
export function istanbulDay(d: Date): string {
  return d.toLocaleDateString('sv-SE', { timeZone: ISTANBUL_TZ });
}

/** Seçilen gün → o günün sonu (İstanbul). Biçimi bozuk ya da takvimde olmayan gün (2027-02-30): null. */
export function istanbulDayEnd(day: string | null | undefined): Date | null {
  if (typeof day !== 'string' || !DAY_RE.test(day)) return null;
  const end = new Date(`${day}T23:59:59+03:00`);
  if (Number.isNaN(end.getTime()) || istanbulDay(end) !== day) return null;
  return end;
}

/** YYYY-MM-DD + N ay; ay sonu taşmaz (31.01 + 1 ay = 28/29.02). */
export function addMonthsDay(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const total = m - 1 + months;
  const year = y + Math.floor(total / 12);
  const month = total % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`;
}

/** Anın İstanbul günü + N gün, YYYY-MM-DD (takvim günü; UTC öğlende hesaplanır) */
export function istanbulDayPlus(now: Date, days: number): string {
  const [y, m, d] = istanbulDay(now).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days, 12)).toISOString().slice(0, 10);
}
