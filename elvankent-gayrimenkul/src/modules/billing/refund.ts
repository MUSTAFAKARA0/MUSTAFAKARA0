/**
 * Havale iadesi: tutar (KDV dahil, TL) ve tarih zorunlu, belge numarası isteğe bağlı. Kurallar veritabanındakiyle aynıdır (bekleyen geçiş IK:
 * supabase/pending/20270619000001_payment_refund.sql); toplamın ödemeyi aşmaması ve tarih sırası orada, ofis kilidi altında denetlenir.
 * İade abonelik dönemini değiştirmez.
 */
import { PAYMENT_ERRORS, parseExtensionPayment, paymentErrorField, type PaymentErrorCode, type PaymentField } from '@/modules/billing/extension-payment';

/** Formdan gelen ham değerler */
export interface RefundInput {
  amount: string;
  refundedOn: string;
  documentNo: string;
}
export const EMPTY_REFUND: RefundInput = { amount: '', refundedOn: '', documentNo: '' };

/** Veritabanı ret kodlarının iletileri (iade ve düzeltmesi) */
export const REFUND_ERRORS = {
  ...PAYMENT_ERRORS,
  amount_required: 'İade tutarını yazın (KDV dahil).',
  paid_on_required: 'İade tarihini seçin.',
  invalid_paid_on: 'Geçerli bir iade tarihi seçin; bugünden ileri olamaz.',
  refund_before_payment: 'İade tarihi ödeme tarihinden önce olamaz.',
  refund_exceeds_payment: 'Toplam iade ödenen tutarı aşamaz.',
  refund_not_transfer: 'İade yalnız "havaleyle ödendi" kaydına eklenir. Sayfayı yenileyin.',
  refund_duplicate: 'Bu iade zaten kaydedildi. Sayfayı yenileyin.',
  refund_not_correctable: 'Bu iade kaydı düzeltilemez. Sayfayı yenileyin.',
  void_with_values: 'Geçersiz sayılan iadede tutar, tarih ve belge numarası olmaz.',
  correction_conflict: 'Bu iade siz bakarken düzeltildi. Sayfa yenilendi; son hâline bakıp gerekirse yeniden düzeltin.',
  correction_unchanged: 'Yeni değerler geçerli kayıtla aynı; düzeltme eklenmedi.',
} as const;

/** Ret kodunun ait olduğu form alanı (iade tarihi alanı da `paidOn` adını kullanır) */
export function refundErrorField(code: string): PaymentField | 'reason' | null {
  if (code === 'refund_exceeds_payment') return 'amount';
  if (code === 'refund_before_payment') return 'paidOn';
  return paymentErrorField(code);
}

/** Girdi istemciden gelir, biçimine güvenilmez. `amount` noktalı ondalık metindir */
export function parseRefund(raw: unknown, now: Date = new Date()): { ok: true; value: { amount: string; refundedOn: string; documentNo: string | null } } | { ok: false; code: PaymentErrorCode; error: string } {
  const f = (raw && typeof raw === 'object' ? raw : {}) as Record<keyof RefundInput, unknown>;
  const p = parseExtensionPayment({ type: 'bank_transfer', amount: f.amount, paidOn: f.refundedOn, documentNo: f.documentNo }, now);
  // Ödeme iletisi "ödeme tarihi" der; tarih kodlarında iade iletisi verilir, ötekilerde ayrıntılı ileti (yazım, IBAN) aynen kalır
  if (!p.ok) return { ...p, error: ['amount_required', 'paid_on_required', 'invalid_paid_on'].includes(p.code) ? REFUND_ERRORS[p.code] : p.error };
  return { ok: true, value: { amount: p.value.amount!, refundedOn: p.value.paidOn!, documentNo: p.value.documentNo } };
}

/** platform_refund_history satırı; seq 0 özgün kayıt, sonrakiler düzeltme */
export interface RefundRecord {
  event_id: string;
  refund_id: string;
  seq: number;
  voided: boolean;
  amount: number | null;
  currency: string | null;
  refunded_on: string | null;
  document_no: string | null;
  reason: string | null;
  created_at: string;
  created_by_name: string | null;
}
export interface RefundChain {
  refundId: string;
  chain: RefundRecord[];
  /** Geçerli kayıt: son düzeltme, yoksa özgün */
  current: RefundRecord;
}

/** Ödeme satırı → iadeleri (eklenme sırasıyla) */
export function groupRefundHistory(records: readonly RefundRecord[]): Map<string, RefundChain[]> {
  const byRefund = new Map<string, RefundRecord[]>();
  for (const r of records) byRefund.set(r.refund_id, [...(byRefund.get(r.refund_id) ?? []), r]);
  const chains = [...byRefund.entries()]
    .map(([refundId, list]) => {
      const chain = [...list].sort((a, b) => a.seq - b.seq);
      return { refundId, chain, current: chain[chain.length - 1] };
    })
    .sort((a, b) => (a.chain[0].created_at === b.chain[0].created_at ? (a.refundId < b.refundId ? -1 : 1) : a.chain[0].created_at < b.chain[0].created_at ? -1 : 1));
  const out = new Map<string, RefundChain[]>();
  for (const c of chains) out.set(c.current.event_id, [...(out.get(c.current.event_id) ?? []), c]);
  return out;
}

const kurus = (v: number) => Math.round(v * 100);
/** Kuruş üzerinden toplar: kayan nokta hatası tutara yansımaz */
export const sumAmounts = (values: readonly number[]) => values.reduce((s, v) => s + kurus(v), 0) / 100;
/** Ödemeden geriye iade edilebilecek tutar */
export const refundableAmount = (paid: number | null, refunds: readonly RefundChain[]) => (kurus(paid ?? 0) - kurus(sumAmounts(refunds.map((r) => (r.current.voided ? 0 : (r.current.amount ?? 0)))))) / 100;
