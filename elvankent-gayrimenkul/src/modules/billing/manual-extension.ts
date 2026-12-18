/**
 * P6-2 · Konsoldan elle dönem uzatma (havale / EFT karşılığı; bekleyen migration PX:
 * supabase/pending/20270607000001_payment_manual_extension.sql). Gerçek tahsilat yoktur.
 *
 * Gün İstanbul günü olarak seçilir ve o günün sonu (UTC+3) kaydedilir. Sınır veritabanıyla aynıdır: şimdiden ve mevcut
 * dönem sonundan sonra, en çok 400 gün ileride. Asıl karar veritabanındadır (aal2 süper yönetici, sunucuda olay kimliği).
 */

import { BIDI_CONTROL_MESSAGE, hasBidiControl } from '@/lib/single-line';
import { addMonthsDay, istanbulDay, istanbulDayEnd } from '@/modules/billing/istanbul-day';

export const MAX_EXTENSION_DAYS = 400;
export const MAX_EXTENSION_NOTE = 500;

export const EXTENSION_PRESETS = [
  { months: 1, label: '+1 ay' },
  { months: 12, label: '+1 yıl' },
] as const;

const DAY_MS = 86_400_000;

/** Seçilen gün → o günün sonu (İstanbul). Geçersiz ya da takvimde olmayan gün: null. */
export function extensionEndFromDay(day: string | null | undefined): Date | null {
  return istanbulDayEnd(day);
}

/** Veritabanı sınırının istemci karşılığı; geçerliyse null. */
export function extensionError(end: Date | null, currentEnd: Date | null, now: Date = new Date()): string | null {
  if (!end) return 'Geçerli bir dönem sonu günü seçin.';
  if (end.getTime() <= now.getTime()) return 'Dönem sonu bugünden sonra olmalıdır.';
  if (currentEnd && end.getTime() <= currentEnd.getTime()) return 'Yeni dönem sonu mevcut dönem sonundan sonra olmalıdır.';
  if (end.getTime() > now.getTime() + MAX_EXTENSION_DAYS * DAY_MS) return `Dönem sonu en çok ${MAX_EXTENSION_DAYS} gün ileride olabilir.`;
  return null;
}

/** Mevcut dönem sonundan (geçmişte ya da yoksa bugünden) itibaren N ay sonrası, YYYY-MM-DD. Ay sonu taşmaz. */
export function presetExtensionDay(currentEnd: Date | null, months: number, now: Date = new Date()): string {
  const base = currentEnd && currentEnd.getTime() > now.getTime() ? currentEnd : now;
  return addMonthsDay(istanbulDay(base), months);
}

// Satır sonu ve sekme dışındaki denetim karakterleri (veritabanı kuralıyla aynı)
const NOTE_CONTROL = /[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
// Görünmez karakterler (veritabanı kuralıyla aynı): C1 denetim (U+0080–009F), sıfır genişlikli boşluk / birleştirici ve yön
// işaretleri (U+200B–200F), Arapça harf işareti (U+061C), satır / paragraf ayırıcı (U+2028, U+2029), BOM (U+FEFF)
const NOTE_INVISIBLE = /[\u0080-\u009f\u200b-\u200f\u061c\u2028\u2029\ufeff]/;

/** Not isteğe bağlıdır; boş → null. Not denetim kaydına YAZILMAZ, yalnız KARAYS notlarına eklenir. */
export function normalizeExtensionNote(note: string | null | undefined): { ok: true; value: string | null } | { ok: false; error: string } {
  // Uçtaki U+FEFF / U+2028 / U+2029'u trim() sessizce siler; veritabanı (btrim) silmez. Bu yüzden kırpmadan ÖNCE denetlenir.
  if (NOTE_INVISIBLE.test(note ?? '')) return { ok: false, error: 'Not görünmez karakter içeriyor (ör. sıfır genişlikli boşluk, yön işareti); metni yeniden yazın.' };
  const v = (note ?? '').trim();
  if (!v) return { ok: true, value: null };
  if (v.length > MAX_EXTENSION_NOTE) return { ok: false, error: `Not en çok ${MAX_EXTENSION_NOTE} karakter olabilir.` };
  if (NOTE_CONTROL.test(v)) return { ok: false, error: 'Not görünmez denetim karakteri içeriyor.' };
  // B-3: yön denetim karakteri (U+202A–202E, U+2066–2069) notun görünen sırasını değiştirir; veritabanı da reddeder
  if (hasBidiControl(v)) return { ok: false, error: `Not ${BIDI_CONTROL_MESSAGE}` };
  return { ok: true, value: v };
}

/** Ödeme olayının iptal kaydı hesabı için gereken alanları (konsolun mevcut olay okumasından; RLS: süper yönetici). */
export interface CancellationEvent {
  subscription_id: string | null;
  kind: string | null;
  occurred_at: string | null;
  created_at: string;
  applied: boolean;
}

const time = (v: string | null) => (v ? new Date(v).getTime() : Number.NaN);

/**
 * Aboneliğin geçmiş tarihli (şimdi ya da önce) iptal kaydı; yoksa null. Konsol süper yöneticisi subscriptions tablosunu
 * okuyamadığı için iptal kaydı, uygulanmış ödeme olaylarından PP kuralıyla (platform_apply_payment_event) yeniden kurulur:
 * uygulanmış 'subscription_cancelled' iptal kaydını o anın (daha erken olanı) yapar; uygulanmış 'payment_succeeded' kaydı,
 * iptal anı ödeme anından önce ya da eşitse kaldırır. Uzatma (ödeme anı = şimdi) aynı kuralla geçmiş tarihli kaydı kaldırır.
 * Güncel abonelik, en son uygulanmış olayın aboneliği sayılır. Olay yoluyla yazılmamış iptal kaydı burada görünmez; asıl
 * kayıt veritabanının denetim kaydıdır (subscription.extended: cancelled_at_from / cancelled_at_to).
 */
export function pastCancellation(events: readonly CancellationEvent[], now: Date = new Date()): Date | null {
  const applied = events
    .filter((e) => e.applied && e.subscription_id && Number.isFinite(time(e.occurred_at)) && (e.kind === 'subscription_cancelled' || e.kind === 'payment_succeeded'))
    .sort((a, b) => time(a.created_at) - time(b.created_at));
  if (applied.length === 0) return null;
  const current = applied[applied.length - 1].subscription_id;
  let cancelled: number | null = null;
  for (const e of applied) {
    if (e.subscription_id !== current) continue;
    const at = time(e.occurred_at);
    if (e.kind === 'subscription_cancelled') {
      if (cancelled === null || cancelled > at) cancelled = at;
    } else if (cancelled !== null && cancelled <= at) {
      cancelled = null;
    }
  }
  return cancelled !== null && cancelled <= now.getTime() ? new Date(cancelled) : null;
}

/** Uzatma sonrası gerçek durum (veritabanı dönüşündeki status) için kullanıcı iletisi. */
export function extensionSuccessMessage(status: string | null | undefined): string {
  if (status === 'past_due') {
    return 'Dönem uzatıldı; abonelik hâlâ gecikmede görünüyor (uzatmadan sonra tarihli başarısız ödeme kaydı var). Ödeme olaylarını kontrol edin.';
  }
  return 'Dönem uzatıldı.';
}
