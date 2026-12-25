/**
 * Elle uzatmanın ödeme bilgisi: tür, KDV dahil tutar, ödeme tarihi ve isteğe bağlı belge numarası; düzeltmelerin nedeni ve zinciri.
 * Kurallar veritabanındakiyle aynıdır (bekleyen geçiş UT: supabase/pending/20270618000001_extension_type.sql); son karar oradadır.
 */
import { hasBidiControl } from '@/lib/single-line';
import { istanbulDay, istanbulDayEnd } from '@/modules/billing/istanbul-day';
import { EXTENSION_TYPE_REQUIRED, NOTE_INVISIBLE, parseExtensionType, type ExtensionType } from '@/modules/billing/manual-extension';

export const MAX_DOCUMENT_NO = 40;
export const MAX_CORRECTION_REASON = 200;
export const FIRST_PAID_DAY = '2020-01-01';
const MAX_KURUS = 100_000_000;

/** Formdan gelen ham değerler */
export interface ExtensionPaymentInput {
  type: ExtensionType | null;
  amount: string;
  paidOn: string;
  documentNo: string;
}
export const EMPTY_PAYMENT: ExtensionPaymentInput = { type: null, amount: '', paidOn: '', documentNo: '' };
export type PaymentField = 'type' | 'amount' | 'paidOn' | 'documentNo';
/** `amount` noktalı ondalık metindir (ör. "1250.50"): kuruş kayan noktaya çevrilmeden veritabanına gider */
export type ExtensionPayment = { type: ExtensionType; amount: string | null; paidOn: string | null; documentNo: string | null };

/** Veritabanı ret kodlarının iletileri (uzatma ve düzeltme ortak) */
export const PAYMENT_ERRORS = {
  extension_type_required: EXTENSION_TYPE_REQUIRED,
  free_with_payment: 'Ücretsiz uzatmada tutar, ödeme tarihi ve belge numarası olmaz.',
  amount_required: 'KDV dahil toplam tutarı yazın.',
  invalid_amount: 'Tutar 0,01 ile 1.000.000,00 TL arasında olmalıdır.',
  paid_on_required: 'Ödeme tarihini seçin.',
  invalid_paid_on: 'Geçerli bir ödeme tarihi seçin (2020 ile bugün arası).',
  invalid_document_no: `Numara en çok ${MAX_DOCUMENT_NO} karakter olabilir; yalnız harf, rakam ve - / . kullanın.`,
  document_no_personal: 'Bu numara IBAN ya da kart numarasına benziyor. Buraya yalnız dekont ya da fatura numarası yazın.',
  invalid_reason: `Düzeltmenin nedenini tek satırda, 3-${MAX_CORRECTION_REASON} karakterle yazın.`,
  reason_personal: 'Nedende IBAN ya da kart numarası var; kişisel bilgi yazmayın.',
} as const;
export type PaymentErrorCode = keyof typeof PAYMENT_ERRORS;
type Bad = { ok: false; code: PaymentErrorCode; error: string };
const bad = (code: PaymentErrorCode, error: string = PAYMENT_ERRORS[code]): Bad => ({ ok: false, code, error });

/** Ret kodunun ait olduğu form alanı */
export function paymentErrorField(code: string): PaymentField | 'reason' | null {
  if (code === 'extension_type_required' || code === 'free_with_payment' || code === 'refund_blocks_free') return 'type';
  if (code === 'amount_required' || code === 'invalid_amount' || code === 'amount_below_refunds') return 'amount';
  if (code === 'paid_on_required' || code === 'invalid_paid_on' || code === 'paid_on_after_refund') return 'paidOn';
  if (code === 'invalid_document_no' || code === 'document_no_personal') return 'documentNo';
  return code === 'invalid_reason' || code === 'reason_personal' ? 'reason' : null;
}

/** Türkçe yazım: nokta binlik, virgül kuruş. "1250.50" gibi iki anlama gelebilen yazım tahmin edilmez, reddedilir. */
export function parseTurkishAmount(raw: string): { ok: true; value: string } | Bad {
  const v = raw.trim().replace(/^₺\s*|\s*(?:₺|TL)$/g, '');
  const m = /^([1-9]\d{0,2}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(v);
  if (!m) return bad('invalid_amount', 'Tutarı şöyle yazın: 1.250,50 (nokta binlik, virgül kuruş).');
  const lira = m[1].replaceAll('.', '');
  const kurus = Number(lira) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  if (kurus <= 0 || kurus > MAX_KURUS) return bad('invalid_amount');
  return { ok: true, value: `${Math.floor(kurus / 100)}.${String(kurus % 100).padStart(2, '0')}` };
}

const luhn = (digits: string) =>
  [...digits].reverse().reduce((sum, c, i) => {
    const n = Number(c) * (i % 2 ? 2 : 1);
    return sum + (n > 9 ? n - 9 : n);
  }, 0) % 10 === 0;

/** Metinde IBAN'a ya da kart numarasına benzeyen numara (veritabanı karşılığı: extension_text_problem) */
export function accountNumberIn(text: string): 'iban' | 'card' | null {
  if (/TR[ .-]*(?:\d[ .-]*){24}/i.test(text) || /\d{24}/.test(text)) return 'iban';
  return (text.match(/\d(?:[ -]?\d){12,18}/g) ?? []).some((x) => luhn(x.replace(/[ -]/g, ''))) ? 'card' : null;
}

/** e-Fatura / e-Arşiv numarası: 3 karakterlik seri + yıl + 9 hane */
const E_INVOICE = /^(?=.*[A-Z])[0-9A-Z]{3}20\d{11}$/;

export function normalizeDocumentNo(raw: unknown): { ok: true; value: string | null } | Bad {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (typeof raw !== 'string') return bad('invalid_document_no');
  const v = raw.trim();
  if (!v) return { ok: true, value: null };
  const bare = v.replace(/[^0-9A-Za-z]/g, '');
  const problem = accountNumberIn(bare);
  if (problem === 'iban') return bad('document_no_personal', 'Bu bir IBAN gibi görünüyor. Buraya yalnız dekont ya da fatura numarası yazın.');
  if (problem === 'card' && !E_INVOICE.test(bare)) return bad('document_no_personal', 'Bu bir kart numarası gibi görünüyor. Buraya yalnız dekont ya da fatura numarası yazın.');
  if (!/^[0-9A-Za-zÇĞİÖŞÜçğıöşü./-]{1,40}$/.test(v)) return bad('invalid_document_no');
  return { ok: true, value: v };
}

/** Ödeme günü hatası; geçerliyse null. "Bugün" Türkiye günüdür. */
export function paidOnError(day: string, now: Date = new Date()): string | null {
  if (!istanbulDayEnd(day) || day < FIRST_PAID_DAY) return PAYMENT_ERRORS.invalid_paid_on;
  return day > istanbulDay(now) ? 'Ödeme tarihi bugünden ileri olamaz.' : null;
}

export function normalizeCorrectionReason(raw: unknown): { ok: true; value: string } | Bad {
  if (typeof raw !== 'string') return bad('invalid_reason');
  const v = raw.trim();
  if (v.length < 3 || v.length > MAX_CORRECTION_REASON || /[\u0001-\u001f\u007f]/.test(v) || NOTE_INVISIBLE.test(raw) || hasBidiControl(v)) return bad('invalid_reason');
  return accountNumberIn(v) ? bad('reason_personal') : { ok: true, value: v };
}

const blank = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

/** Tür ve ödeme bilgisinin ortak denetimi (form ve sunucu). Girdi istemciden gelir, biçimine güvenilmez. */
export function parseExtensionPayment(raw: unknown, now: Date = new Date()): { ok: true; value: ExtensionPayment } | Bad {
  const f = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<PaymentField, unknown>>;
  const type = parseExtensionType(f.type);
  if (!type) return bad('extension_type_required');
  if (type === 'free') {
    if (![f.amount, f.paidOn, f.documentNo].every(blank)) return bad('free_with_payment');
    return { ok: true, value: { type, amount: null, paidOn: null, documentNo: null } };
  }
  if (blank(f.amount)) return bad('amount_required');
  if (typeof f.amount !== 'string') return bad('invalid_amount');
  const amount = parseTurkishAmount(f.amount);
  if (!amount.ok) return amount;
  if (blank(f.paidOn)) return bad('paid_on_required');
  if (typeof f.paidOn !== 'string') return bad('invalid_paid_on');
  const dayError = paidOnError(f.paidOn, now);
  if (dayError) return bad('invalid_paid_on', dayError);
  const no = normalizeDocumentNo(f.documentNo);
  if (!no.ok) return no;
  return { ok: true, value: { type, amount: amount.value, paidOn: f.paidOn, documentNo: no.value } };
}

const TRY = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Forma geri yazılan tutar: 1250.5 → "1.250,50" */
export const amountInput = (amount: number | null) => (amount === null ? '' : TRY.format(amount));

/** platform_extension_history satırı; seq 0 özgün kayıt, sonrakiler düzeltme */
export interface ExtensionRecord {
  event_id: string;
  seq: number;
  extension_type: string;
  amount: number | null;
  currency: string | null;
  paid_on: string | null;
  document_no: string | null;
  reason: string | null;
  created_at: string;
  created_by_name: string | null;
}
export interface ExtensionChain {
  eventId: string;
  chain: ExtensionRecord[];
  /** Geçerli değer: son düzeltme, yoksa özgün kayıt */
  current: ExtensionRecord;
}

/** Kayıtları uzatma başına zincirler; en yeni uzatma başta */
export function groupExtensionHistory(records: readonly ExtensionRecord[]): ExtensionChain[] {
  const byEvent = new Map<string, ExtensionRecord[]>();
  for (const r of records) byEvent.set(r.event_id, [...(byEvent.get(r.event_id) ?? []), r]);
  return [...byEvent.entries()]
    .map(([eventId, list]) => {
      const chain = [...list].sort((a, b) => a.seq - b.seq);
      return { eventId, chain, current: chain[chain.length - 1] };
    })
    .sort((a, b) => (a.chain[0].created_at < b.chain[0].created_at ? 1 : -1));
}
