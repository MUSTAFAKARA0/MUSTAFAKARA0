import { ZodError } from 'zod';
import { etiketHaritasi, trCevirici, type Modul, type Sozluk, type T } from '@/i18n/cekirdek';
import { panelDiliAcik } from '@/i18n/panel-cerez';
import { DOGRULAMA } from '@/i18n/tr/ortak/dogrulama';
import { EYLEM } from '@/i18n/tr/panel/eylem';
import { zodIletisi } from '@/lib/zod-tr';

/**
 * Sunucu işlemlerinin (server action) standart dönüş tipi. Kullanıcıya her
 * zaman ne olduğunu, işlemin gerçekleşip gerçekleşmediğini ve tekrar
 * denenebilir olup olmadığını anlatan, kullanıcının panel dilinde bir mesaj döner.
 */
export type ActionResult<T = null> =
  | { ok: true; data: T; message?: string }
  | { ok: false; error: string; code?: string; fieldErrors?: Record<string, string[]> };

type EylemT = T<typeof EYLEM.tr>;
/** Bir modülün, kullanıcının dilindeki çeviricisi */
export type Cevir = <D extends Sozluk>(m: Modul<D>) => T<D>;
/** Kullanıcının dilinde üretilen ileti: `(t) => t('yetkiYok')` (EYLEM sözlüğü) ya da `(_, cevir) => cevir(M)('anahtar')` */
export type Ileti = (t: EylemT, cevir: Cevir) => string;

/**
 * İşlem hatası. İleti hazır metindir (eylem kendi sözlüğünden, kullanıcının dilinde kurar: `const t = await panelT(M)`) ya da
 * EYLEM sözlüğünden bir işlevdir; `message` işlevin Türkçesidir.
 */
export class ActionError extends Error {
  readonly code?: string;
  readonly fieldErrors?: Record<string, string[]>;
  readonly ileti?: Ileti;
  constructor(message: string | Ileti, code?: string, fieldErrors?: Record<string, string[]>) {
    super(typeof message === 'string' ? message : message(trCevirici(EYLEM), trCevirici));
    this.name = 'ActionError';
    this.code = code;
    this.fieldErrors = fieldErrors;
    if (typeof message !== 'string') this.ileti = message;
  }
}

export class UnauthenticatedError extends ActionError {
  constructor() {
    super((t) => t('oturumBitti'), 'unauthenticated');
  }
}

export class ForbiddenError extends ActionError {
  constructor(message: string | Ileti = (t) => t('yetkiYok')) {
    super(message, 'forbidden');
  }
}

export class NotFoundError extends ActionError {
  constructor(message: string | Ileti = (t) => t('bulunamadi')) {
    super(message, 'not_found');
  }
}

interface DbErrorLike {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}

const TURKCE = /[ğüşıöçĞÜŞİÖÇ]/;

/** Veritabanı hatasının iletisi, `t`nin dilinde. Veritabanının kendi açıklaması (hint) Türkçedir; karşılığı yoksa olduğu gibi gösterilir. */
export function mapDbError(error: DbErrorLike, t: EylemT = trCevirici(EYLEM)): string {
  const key = error.message ?? '';
  if (key === 'publish_checklist') {
    const eksik: Record<string, string> = etiketHaritasi(EYLEM, 'eksik', t);
    const missing = (error.details ?? '').split(',').filter(Boolean).map((k) => eksik[k] ?? k);
    return missing.length ? t('yayinEksikleri', { liste: missing.join(', ') }) : t('yayinEksik');
  }
  // Kısıtlı aşama: veritabanının işleme özel açıklaması (ör. düzenleme kilidi, birleştirme) genel mesajdan daha doğrudur
  if (key === 'subscription_restricted' && error.hint && TURKCE.test(error.hint) && t.locale === 'tr') return error.hint;
  const bilinen: Record<string, string> = etiketHaritasi(EYLEM, 'db', t);
  if (Object.hasOwn(bilinen, key)) return bilinen[key];
  // Talep bütçe aralığı kuralı (leads_budget_range): genel "geçersiz değer" yerine nedenini söyler
  if (error.code === '23514' && key.includes('leads_budget_range')) return t('butceAraligi');
  // Durum geçişi: Türkçede veritabanının iki durumu da adıyla sayan açıklaması kalır, başka dilde karşılığı
  if (key === 'invalid_status_transition' && t.locale !== 'tr') return t('gecisGecersiz');
  if (error.hint && TURKCE.test(error.hint)) return error.hint;
  switch (error.code) {
    case '23505':
      return t('degerKullaniliyor');
    case '23503':
      return t('iliskiliYok');
    case '23514':
    case '22P02':
    case '22001':
      return t('degerGecersiz');
    case '42501':
      return t('yetkiYok');
    case 'PGRST116':
      return t('bulunamadi');
    default:
      return t('dbReddetti');
  }
}

/** Hatayı kullanıcıya gösterilebilir sonuca çevirir (`cevir`in dilinde; verilmezse Türkçe). Ayrıntı yalnızca sunucu loguna yazılır. */
export function toActionFailure(error: unknown, cevir: Cevir = trCevirici): { ok: false; error: string; code?: string; fieldErrors?: Record<string, string[]> } {
  const t = cevir(EYLEM);
  if (error instanceof ActionError) {
    return { ok: false, error: error.ileti?.(t, cevir) ?? error.message, code: error.code, fieldErrors: error.fieldErrors };
  }
  if (error instanceof ZodError) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of error.issues) {
      const key = issue.path.join('.') || '_';
      (fieldErrors[key] ??= []).push(zodIletisi(issue, cevir(DOGRULAMA)));
    }
    return { ok: false, error: t('alanlar'), code: 'validation', fieldErrors };
  }
  if (error && typeof error === 'object' && 'message' in error && ('code' in error || 'details' in error)) {
    const e = error as DbErrorLike;
    console.warn('[action] db error', { code: e.code, message: e.message });
    return { ok: false, error: mapDbError(e, t), code: e.message };
  }
  if (error instanceof TypeError && /fetch/i.test(error.message)) {
    return { ok: false, error: t('baglanti'), code: 'network' };
  }
  // Next.js yönlendirme/404 istisnaları yeniden fırlatılmalı
  if (error && typeof error === 'object' && 'digest' in error && typeof (error as { digest: unknown }).digest === 'string') {
    const digest = (error as { digest: string }).digest;
    if (digest.startsWith('NEXT_REDIRECT') || digest.startsWith('NEXT_HTTP_ERROR_FALLBACK')) throw error;
  }
  console.error('[action] unexpected error', error);
  return { ok: false, error: t('beklenmeyen'), code: 'unexpected' };
}

/** Veritabanı hatasını ActionError olarak fırlatır (akışı kesmek için). */
export function assertNoDbError(error: DbErrorLike | null | undefined): void {
  if (error) throw Object.assign(new ActionError((t) => mapDbError(error, t), error.message), { cause: error });
}

/** İsteğin panel dilinde çevirici (servis katmanı); anahtar kapalıyken (PANEL_DIL) istek hiç okunmaz, Türkçedir */
export async function istekCevirici(): Promise<Cevir> {
  if (!panelDiliAcik()) return trCevirici;
  const { panelCevirici } = await import('@/platform/auth/panel-dili');
  return panelCevirici();
}

/** `toActionFailure`, isteğin panel dilinde; anahtar kapalıyken (PANEL_DIL) istek hiç okunmaz, ileti Türkçedir */
export async function panelHatasi(error: unknown): Promise<ReturnType<typeof toActionFailure>> {
  return toActionFailure(error, await istekCevirici());
}

/** `message`: başarı iletisi; hazır metin ya da kullanıcının dilinde kurulan ileti */
export async function runAction<T>(fn: () => Promise<T>, message?: string | Ileti): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    if (typeof message !== 'function') return { ok: true, data, message };
    const cevir = await istekCevirici();
    return { ok: true, data, message: message(cevir(EYLEM), cevir) };
  } catch (error) {
    return panelHatasi(error);
  }
}
