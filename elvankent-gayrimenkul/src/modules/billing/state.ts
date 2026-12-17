/**
 * P6 · Ödeme olayı durum makinesi (saf; yan etki yok). Veritabanındaki platform_apply_payment_event() ile AYNI kurallar
 * (supabase/pending/20270531000001_payment_provider.sql); tests/security/payment-provider.test.mjs ikisini karşılaştırır.
 * Asıl karar veritabanında verilir; bu modül arayüzde önizleme, testler ve sağlayıcı sürücüleri içindir.
 *
 *   payment_succeeded       ileri tarihli dönem sonu → active + renewal_at (daha yeni başarısızlık varsa past_due sürer)
 *   payment_failed          yalnız son başarılı ödemeden YENİ ise ve dönemli aktifte → past_due; eskiyse 'stale'
 *   subscription_cancelled  cancelled_at = olay zamanı; durum değişmez (dönem sonunda iptal); eskiyse 'stale'
 *   payment_pending, refund yalnız kayıt (iadede hak otomatik kesilmez)
 */
import type { PaymentEventKind } from '@/modules/billing/provider/types';

export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'cancelled' | 'expired';

export type ApplyResult =
  | 'applied'
  | 'no_extension'
  | 'past_due'
  | 'stale'
  | 'cancel_scheduled'
  | 'recorded'
  | 'inactive_subscription'
  | 'no_subscription';

export interface SubscriptionSnapshot {
  status: SubscriptionStatus;
  renewalAt: Date | null;
  cancelledAt: Date | null;
  /** Bu olaydan önce kaydedilmiş son başarılı / başarısız ödemenin olay zamanı. */
  lastSucceededAt: Date | null;
  lastFailedAt: Date | null;
}

export interface PaymentEventInput {
  kind: PaymentEventKind;
  occurredAt: Date;
  periodEnd: Date | null;
}

export interface Transition {
  result: ApplyResult;
  /** Abonelik değişiyorsa yeni alanlar; değişmiyorsa null. */
  next: { status: SubscriptionStatus; renewalAt: Date | null; cancelledAt: Date | null } | null;
}

const CURRENT: readonly SubscriptionStatus[] = ['trialing', 'active', 'past_due'];
const MAX_PERIOD_MS = 400 * 86_400_000;
const MAX_FUTURE_SKEW_MS = 10 * 60_000;

export class InvalidPaymentEvent extends Error {
  readonly code: 'invalid_occurred_at' | 'invalid_period_end';
  constructor(code: 'invalid_occurred_at' | 'invalid_period_end') {
    super(code);
    this.code = code;
  }
}

/** Veritabanının reddettiği girdiler (sağlayıcı yeniden göndermemeli; olay kaydedilmez). */
export function validatePaymentEvent(event: PaymentEventInput, now: Date): void {
  const t = event.occurredAt?.getTime();
  if (!Number.isFinite(t) || t > now.getTime() + MAX_FUTURE_SKEW_MS) throw new InvalidPaymentEvent('invalid_occurred_at');
  if (event.kind === 'payment_succeeded') {
    const end = event.periodEnd?.getTime();
    if (!Number.isFinite(end) || (end as number) > now.getTime() + MAX_PERIOD_MS) throw new InvalidPaymentEvent('invalid_period_end');
  }
}

const after = (a: Date | null, b: Date | null) => a !== null && b !== null && a.getTime() > b.getTime();

export function transition(sub: SubscriptionSnapshot | null, event: PaymentEventInput, now: Date = new Date()): Transition {
  validatePaymentEvent(event, now);
  if (!sub) return { result: 'no_subscription', next: null };
  const at = event.occurredAt;
  switch (event.kind) {
    case 'payment_succeeded': {
      const end = event.periodEnd as Date;
      if (!CURRENT.includes(sub.status)) return { result: 'inactive_subscription', next: null };
      if (end.getTime() <= now.getTime() || (sub.renewalAt && end.getTime() <= sub.renewalAt.getTime())) return { result: 'no_extension', next: null };
      const keepPastDue = sub.status === 'past_due' && after(sub.lastFailedAt, at);
      const keepCancel = after(sub.cancelledAt, at);
      return {
        result: 'applied',
        next: { status: keepPastDue ? 'past_due' : 'active', renewalAt: end, cancelledAt: keepCancel ? sub.cancelledAt : null },
      };
    }
    case 'payment_failed': {
      if (sub.lastSucceededAt && at.getTime() <= sub.lastSucceededAt.getTime()) return { result: 'stale', next: null };
      // Süresiz aktif (dönem sonu yok) başarısız olayla gecikmeye düşmez
      if (sub.status === 'active' && sub.renewalAt) {
        return { result: 'past_due', next: { status: 'past_due', renewalAt: sub.renewalAt, cancelledAt: sub.cancelledAt } };
      }
      return { result: 'recorded', next: null };
    }
    case 'subscription_cancelled': {
      if (!CURRENT.includes(sub.status)) return { result: 'inactive_subscription', next: null };
      if (sub.lastSucceededAt && at.getTime() < sub.lastSucceededAt.getTime()) return { result: 'stale', next: null };
      if (sub.cancelledAt === null || sub.cancelledAt.getTime() > at.getTime()) {
        return { result: 'cancel_scheduled', next: { status: sub.status, renewalAt: sub.renewalAt, cancelledAt: at } };
      }
      return { result: 'recorded', next: null };
    }
    case 'payment_pending':
    case 'refund':
      return { result: 'recorded', next: null };
    default: {
      const never: never = event.kind;
      throw new Error(`unknown_kind:${String(never)}`);
    }
  }
}
