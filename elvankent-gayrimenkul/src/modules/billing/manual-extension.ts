/**
 * P6-2 · Konsoldan elle dönem uzatma (havale / EFT karşılığı; bekleyen migration PX:
 * supabase/pending/20270607000001_payment_manual_extension.sql). Gerçek tahsilat yoktur.
 *
 * Gün İstanbul günü olarak seçilir ve o günün sonu (UTC+3) kaydedilir. Sınır veritabanıyla aynıdır: şimdiden ve mevcut
 * dönem sonundan sonra, en çok 400 gün ileride. Asıl karar veritabanındadır (aal2 süper yönetici, sunucuda olay kimliği).
 */

import { BIDI_CONTROL_MESSAGE, hasBidiControl } from '@/lib/single-line';

export const MAX_EXTENSION_DAYS = 400;
export const MAX_EXTENSION_NOTE = 500;

export const EXTENSION_PRESETS = [
  { months: 1, label: '+1 ay' },
  { months: 12, label: '+1 yıl' },
] as const;

const TZ = 'Europe/Istanbul';
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

const istanbulDay = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: TZ });

/** Seçilen gün → o günün sonu (İstanbul). Geçersiz ya da takvimde olmayan gün: null. */
export function extensionEndFromDay(day: string | null | undefined): Date | null {
  if (typeof day !== 'string' || !DAY_RE.test(day)) return null;
  const end = new Date(`${day}T23:59:59+03:00`);
  if (Number.isNaN(end.getTime()) || istanbulDay(end) !== day) return null;
  return end;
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
  const [y, m, d] = istanbulDay(base).split('-').map(Number);
  const total = m - 1 + months;
  const year = y + Math.floor(total / 12);
  const month = total % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`;
}

// Satır sonu ve sekme dışındaki denetim karakterleri (veritabanı kuralıyla aynı)
const NOTE_CONTROL = /[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

/** Not isteğe bağlıdır; boş → null. Not denetim kaydına YAZILMAZ, yalnız KARAYS notlarına eklenir. */
export function normalizeExtensionNote(note: string | null | undefined): { ok: true; value: string | null } | { ok: false; error: string } {
  const v = (note ?? '').trim();
  if (!v) return { ok: true, value: null };
  if (v.length > MAX_EXTENSION_NOTE) return { ok: false, error: `Not en çok ${MAX_EXTENSION_NOTE} karakter olabilir.` };
  if (NOTE_CONTROL.test(v)) return { ok: false, error: 'Not görünmez denetim karakteri içeriyor.' };
  // B-3: yön denetim karakteri (U+202A–202E, U+2066–2069) notun görünen sırasını değiştirir; veritabanı da reddeder
  if (hasBidiControl(v)) return { ok: false, error: `Not ${BIDI_CONTROL_MESSAGE}` };
  return { ok: true, value: v };
}
