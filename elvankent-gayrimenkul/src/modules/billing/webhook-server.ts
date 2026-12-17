import 'server-only';
/**
 * P6 · Webhook işleyicisinin gerçek bağımlılıkları (service_role istemcisi). Yalnız sunucuda.
 * Veritabanı kilidi okunamazsa ödeme KAPALI sayılır.
 */
import { createServiceClient } from '@/lib/supabase/server';
import { selectPaymentProvider } from '@/modules/billing/provider/registry';
import type { ApplyOutcome, WebhookDeps, WebhookLogEntry } from '@/modules/billing/webhook';

/** Kalıcı ret kodları (SQL: invalid_*, subscription_ref_required, org_mismatch). Diğer her hata geçici sayılır. */
const PERMANENT = /invalid_event|invalid_occurred_at|invalid_period_end|invalid_payload_sha256|invalid_amount|subscription_ref_required|org_mismatch/;

export function createWebhookDeps(): WebhookDeps {
  return {
    selectProvider: () => selectPaymentProvider(process.env),
    onlineEnabled: async () => {
      const service = createServiceClient();
      if (!service) return false;
      const { data, error } = await service.from('platform_settings').select('accept_online_payments').eq('id', true).maybeSingle();
      return !error && data?.accept_online_payments === true;
    },
    apply: async (event, payloadSha256): Promise<ApplyOutcome> => {
      const service = createServiceClient();
      if (!service) return { ok: false, retryable: true };
      const { data, error } = await service.rpc('platform_apply_payment_event', {
        p_provider: event.provider,
        p_event_id: event.providerEventId,
        p_kind: event.kind,
        p_occurred_at: event.occurredAt,
        p_subscription_ref: event.providerSubscriptionRef,
        p_period_end: event.periodEnd ?? undefined,
        p_amount: event.amount ?? undefined,
        p_currency: event.currency ?? undefined,
        p_payload_sha256: payloadSha256,
      });
      if (error) return { ok: false, retryable: !PERMANENT.test(`${error.message} ${error.hint ?? ''}`) };
      return { ok: true, result: typeof data === 'string' ? data : 'unknown' };
    },
    log: (entry: WebhookLogEntry) => {
      console.info('[payment-webhook]', JSON.stringify(entry));
    },
  };
}
