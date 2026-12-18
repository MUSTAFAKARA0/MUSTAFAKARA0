/**
 * Abonelik dönemi (ST, supabase/pending/20270524000001_subscription_term.sql): konsoldan elle "Aktif" atamada dönem sonu.
 *
 * Dönem sonu (renewal_at) olmayan aktif abonelik veritabanında süresiz tam hak sayılır (org_entitlement_core:
 * active_open_ended). Elle atamada bu durum açılmaz: konsol dönem sonunu zorunlu ister, veritabanı verilmezse 1 ay yazar.
 * Gün İstanbul günü olarak seçilir ve o günün sonu (UTC+3) kaydedilir. Sınır veritabanıyla aynı: bugünden sonra, en çok 400 gün.
 * Mevcut süresiz abonelikler değişmez; konsol yalnız uyarır.
 */

export const MAX_RENEWAL_DAYS = 400;

/** Plan ataması ödemesiz hak açar: yalnız iki adımlı doğrulanmış (aal2) süper yönetici (konsol formu ve eylem aynı metni kullanır) */
export const PLAN_AAL2_REQUIRED = 'Bu işlem için iki adımlı doğrulama gerekir. Hesabınızda iki adımlı doğrulamayı açın ve kodla giriş yapın.';

export const RENEWAL_PRESETS = [
  { id: '1m', label: '1 ay', months: 1 },
  { id: '1y', label: '1 yıl', months: 12 },
] as const;

export type RenewalPreset = (typeof RENEWAL_PRESETS)[number]['id'];

const TZ = 'Europe/Istanbul';
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Bugünden (İstanbul günü) itibaren hazır dönemin son günü, YYYY-MM-DD. Ay sonu taşmaz (31.01 + 1 ay = 28/29.02). */
export function presetRenewalDay(preset: RenewalPreset, now: Date = new Date()): string {
  const months = RENEWAL_PRESETS.find((p) => p.id === preset)?.months ?? 1;
  const [y, m, d] = now.toLocaleDateString('sv-SE', { timeZone: TZ }).split('-').map(Number);
  const total = m - 1 + months;
  const year = y + Math.floor(total / 12);
  const month = total % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(d, lastDay);
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Seçilen gün → o günün sonu (İstanbul, UTC+3). Geçersiz gün: null. */
export function renewalEndFromDay(day: string | null | undefined): Date | null {
  const m = typeof day === 'string' ? DAY_RE.exec(day) : null;
  if (!m) return null;
  const end = new Date(`${day}T23:59:59+03:00`);
  if (Number.isNaN(end.getTime())) return null;
  // 2027-02-30 gibi takvimde olmayan gün kabul edilmez
  if (end.toLocaleDateString('sv-SE', { timeZone: TZ }) !== day) return null;
  return end;
}

/** İstanbul günü (YYYY-MM-DD) + n gün; takvim günü üzerinden (UTC öğlende hesap, yaz saati yok) */
function istanbulDayPlus(now: Date, days: number): string {
  const [y, m, d] = now.toLocaleDateString('sv-SE', { timeZone: TZ }).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days, 12)).toISOString().slice(0, 10);
}

/**
 * Tarih alanının sınırları: en erken yarın, en geç bugün + (400 − 1) gün. Gün sonu kaydedildiği için bugün + 400 günün sonu
 * her zaman 400 günü aşar ve sunucu / veritabanı reddeder; alan yalnız her zaman kabul edilen günleri sunar.
 */
export function renewalDayBounds(now: Date = new Date()): { min: string; max: string } {
  return { min: istanbulDayPlus(now, 1), max: istanbulDayPlus(now, MAX_RENEWAL_DAYS - 1) };
}

/** Veritabanı sınırının istemci karşılığı; geçerliyse null. "Bugün" (bu gecenin sonu) de reddedilir: mesaj "bugünden sonra". */
export function renewalEndError(end: Date, now: Date = new Date()): string | null {
  const todayEnd = renewalEndFromDay(istanbulDayPlus(now, 0));
  if (end.getTime() <= now.getTime() || (todayEnd && end.getTime() <= todayEnd.getTime())) return 'Dönem sonu bugünden sonra olmalıdır.';
  if (end.getTime() > now.getTime() + MAX_RENEWAL_DAYS * 86_400_000) return `Dönem sonu en çok ${MAX_RENEWAL_DAYS} gün ileride olabilir.`;
  return null;
}

/**
 * Süresiz aktif abonelik: Aktif, dönem sonu yok ve iptal bildirimi yok (veritabanı org_entitlement_core ile aynı tanım).
 * cancelled_at verilmeyen satırda (platform_organizations bu alanı döndürmez) yalnız ilk iki koşula bakılır; konsol listesi
 * bu yüzden kesin kümeyi abonelik tablosundan okur (open-ended.ts).
 */
export function isOpenEndedActive(row: { subscription_status?: string | null; renewal_at?: string | null; cancelled_at?: string | null }): boolean {
  return row.subscription_status === 'active' && !row.renewal_at && !row.cancelled_at;
}
