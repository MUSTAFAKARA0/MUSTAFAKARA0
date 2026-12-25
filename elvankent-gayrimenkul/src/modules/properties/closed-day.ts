import { istanbulDay, istanbulDayEnd, istanbulDayPlus } from '@/modules/billing/istanbul-day';

/**
 * Satılan / kiralanan ilan ne zaman siteden kalkar? Kuralın uygulamadaki tek yeri; veritabanındaki karşılığı okuma kuralının çağırdığı
 * listing_closed_visible (supabase/pending/20270620000001_listing_fields.sql).
 *
 * İlan, satış gününden sonraki 3. günün sonuna (23.59, Türkiye) kadar görünür: pazartesi satılan perşembe günü boyunca durur, cuma
 * 00.00'da kalkar. Zamanlanmış iş yoktur; kural her okumada ve her çizimde saate bakar. Veritabanı satırı zaten vermez; buradaki
 * denetim, sınırdan önce önbelleğe alınmış satırı da eler.
 */
export const CLOSED_VISIBLE_DAYS = 3;

export interface ClosedRow {
  status: string;
  /** Satış / kiralama günü. undefined: geçiş uygulanmamış, kural işlemez (ilan önceki gibi sitede kalır) */
  closed_on?: string | null;
  status_changed_at?: string | null;
}

export const isClosedStatus = (status: string): boolean => status === 'sold' || status === 'rented';

/** Satış / kiralama günü (YYYY-MM-DD); yazılmamışsa durumun değiştiği Türkiye günü, o da yoksa null */
export function closedDay(row: ClosedRow): string | null {
  return row.closed_on ?? (row.status_changed_at ? istanbulDay(new Date(row.status_changed_at)) : null);
}

/** İlanın sitede göründüğü son gün */
export function lastVisibleDay(day: string): string {
  return istanbulDayPlus(new Date(`${day}T12:00:00+03:00`), CLOSED_VISIBLE_DAYS);
}

/** Satılmış / kiralanmış ilan siteden kalktı mı (günü bilinmeyen kalkmış sayılır) */
export function isOffSite(row: ClosedRow, now: Date = new Date()): boolean {
  if (!isClosedStatus(row.status) || row.closed_on === undefined) return false;
  const day = closedDay(row);
  return day === null || istanbulDay(now) > lastVisibleDay(day);
}

const DETAIL_PATH = /^\/ilan\/[^/]+$/;
const DAY_KEY = /~\d{8}$/;

/**
 * İlan sayfasının iç adresine o günün anahtarını ekler. ISR, süresi dolan sayfayı ilk isteyene bir kez daha eski hâliyle verir; anahtar
 * günü taşıdığı için gece yarısından sonra dünkü sayfa kullanılamaz, ilk istek sayfayı yeniden çizer. Adres çubuğu değişmez.
 */
export function dayKeyedPath(pathname: string, now: Date): string {
  return DETAIL_PATH.test(pathname) ? `${pathname}~${istanbulDay(now).replaceAll('-', '')}` : pathname;
}

export function splitDayKey(segment: string): string {
  return segment.replace(DAY_KEY, '');
}

/** Paylaşım görseli: ortak önbellekte en çok bir saat, tarayıcıda hiç; satılmış ilanda gece yarısını geçmez. Eski kopya süresi dolunca bir daha verilmez */
export function listingOgCache(status: string, now: Date): string {
  const left = Math.floor(((istanbulDayEnd(istanbulDay(now)) as Date).getTime() + 1000 - now.getTime()) / 1000);
  const age = isClosedStatus(status) ? Math.min(3600, Math.max(0, left)) : 3600;
  return `public, max-age=0, s-maxage=${age}`;
}

const longDay = new Intl.DateTimeFormat('tr-TR', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' });
const shortDay = new Intl.DateTimeFormat('tr-TR', { timeZone: 'UTC', day: 'numeric', month: 'short' });
/** "24 Aralık 2026 Perşembe" */
export const formatDayLong = (day: string): string => longDay.format(new Date(`${day}T12:00:00Z`));
/** "24 Ara" */
export const formatDayShort = (day: string): string => shortDay.format(new Date(`${day}T12:00:00Z`)).replace(' ', '\u00a0');

/** İlan listesindeki kısa not; satılmamış ilanda ya da geçiş yokken null */
export function closedNote(row: ClosedRow, now: Date = new Date()): string | null {
  if (!isClosedStatus(row.status) || row.closed_on === undefined) return null;
  const day = closedDay(row);
  if (day === null) return 'Sitede görünmüyor';
  const last = formatDayShort(lastVisibleDay(day));
  return isOffSite(row, now) ? `Siteden kalktı: ${last}` : `Siteden kalkar: ${last} 23.59`;
}
