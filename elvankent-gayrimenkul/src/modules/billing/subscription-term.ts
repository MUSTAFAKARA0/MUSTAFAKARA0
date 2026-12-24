/**
 * Abonelik dönemi (ST, supabase/pending/20270524000001_subscription_term.sql): konsoldan elle "Aktif" atamada dönem sonu.
 *
 * Dönem sonu (renewal_at) olmayan aktif abonelik veritabanında süresiz tam hak sayılır (org_entitlement_core:
 * active_open_ended). Elle atamada bu durum açılmaz: konsol dönem sonunu zorunlu ister, veritabanı verilmezse 1 ay yazar.
 * Gün İstanbul günü olarak seçilir ve o günün sonu (UTC+3) kaydedilir. Sınır veritabanıyla aynı: bugünden sonra, en çok 400 gün.
 * Mevcut süresiz abonelikler değişmez; konsol yalnız uyarır.
 */

import { trCevirici, type T } from '@/i18n/cekirdek';
import { ABONELIK_KURALI } from '@/i18n/tr/konsol/abonelik-kurali';
import { addMonthsDay, istanbulDay, istanbulDayEnd, istanbulDayPlus } from '@/modules/billing/istanbul-day';

/** Abonelik kurallarının çeviricisi; verilmezse Türkçe */
export type KuralT = T<typeof ABONELIK_KURALI.tr>;

export const MAX_RENEWAL_DAYS = 400;

/** Plan ataması ödemesiz hak açar: yalnız iki adımlı doğrulanmış (aal2) süper yönetici (konsol formu ve eylem aynı metni kullanır) */
export const PLAN_AAL2_REQUIRED = ABONELIK_KURALI.tr.ikiAdimGerekli;

export const RENEWAL_PRESETS = [
  { id: '1m', label: ABONELIK_KURALI.tr['hazir.1m'], months: 1 },
  { id: '1y', label: ABONELIK_KURALI.tr['hazir.1y'], months: 12 },
] as const;

export type RenewalPreset = (typeof RENEWAL_PRESETS)[number]['id'];

/**
 * Hazır dönemin son günü, YYYY-MM-DD: mevcut bitişten (ileri tarihliyse), yoksa bugünden (İstanbul günü) sayılır; erken ödeyen
 * ofis kalan günlerini kaybetmez (elle uzatmayla aynı kural: presetExtensionDay). Ay sonu taşmaz (31.01 + 1 ay = 28/29.02).
 */
export function presetRenewalDay(preset: RenewalPreset, now: Date = new Date(), currentEnd: Date | null = null): string {
  const months = RENEWAL_PRESETS.find((p) => p.id === preset)?.months ?? 1;
  const base = currentEnd && currentEnd.getTime() > now.getTime() ? currentEnd : now;
  return addMonthsDay(istanbulDay(base), months);
}

/** Seçilen gün → o günün sonu (İstanbul, UTC+3). Geçersiz gün: null. */
export function renewalEndFromDay(day: string | null | undefined): Date | null {
  return istanbulDayEnd(day);
}

/**
 * Tarih alanının sınırları: en erken yarın, en geç bugün + (400 − 1) gün. Gün sonu kaydedildiği için bugün + 400 günün sonu
 * her zaman 400 günü aşar ve sunucu / veritabanı reddeder; alan yalnız her zaman kabul edilen günleri sunar.
 */
export function renewalDayBounds(now: Date = new Date()): { min: string; max: string } {
  return { min: istanbulDayPlus(now, 1), max: istanbulDayPlus(now, MAX_RENEWAL_DAYS - 1) };
}

/** Veritabanı sınırının istemci karşılığı; geçerliyse null. "Bugün" (bu gecenin sonu) de reddedilir: mesaj "bugünden sonra". */
export function renewalEndError(end: Date, now: Date = new Date(), t: KuralT = trCevirici(ABONELIK_KURALI)): string | null {
  const todayEnd = istanbulDayEnd(istanbulDay(now));
  if (end.getTime() <= now.getTime() || (todayEnd && end.getTime() <= todayEnd.getTime())) return t('donem.gecmis');
  if (end.getTime() > now.getTime() + MAX_RENEWAL_DAYS * 86_400_000) return t('donem.uzak', { n: MAX_RENEWAL_DAYS });
  return null;
}

/**
 * Süresiz aktif abonelik: Aktif, dönem sonu yok ve iptal bildirimi yok (veritabanı org_entitlement_core ile aynı tanım).
 * cancelled_at verilmeyen satırda (platform_organizations bu alanı döndürmez) yalnız ilk iki koşula bakılır; konsol listesi
 * bu yüzden kesin kümeyi veritabanından okur (platform_open_ended_orgs; open-ended.ts).
 */
export function isOpenEndedActive(row: { subscription_status?: string | null; renewal_at?: string | null; cancelled_at?: string | null }): boolean {
  return row.subscription_status === 'active' && !row.renewal_at && !row.cancelled_at;
}
