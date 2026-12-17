/**
 * P6 · SAHTE ödeme sağlayıcısı — YALNIZ yerel test ve E2E. Gerçek ağ bağlantısı, kart ya da para yoktur.
 *
 * Production'da YÜKLENEMEZ: modül değerlendirilirken NODE_ENV/VERCEL_ENV 'production' ise hata fırlatır; ayrıca
 * registry.ts bu modülü yalnız izinli ortamda ve dinamik içe aktarmayla yükler (tests/unit/payment-provider.test.mjs).
 *
 * Webhook: gövde JSON (tek olay), imza `x-fake-signature: <hex HMAC-SHA256(PAYMENT_FAKE_SECRET, ham gövde)>`.
 */
import { MAX_WEBHOOK_BYTES, sha256Hex, verifyHmacSha256 } from '@/modules/billing/webhook-signature';
import {
  PAYMENT_CURRENCIES,
  PAYMENT_EVENT_KINDS,
  type NormalizedEvent,
  type PaymentCurrency,
  type PaymentEnv,
  type PaymentEventKind,
  type PaymentProvider,
  type WebhookParseResult,
} from '@/modules/billing/provider/types';

export const FAKE_PROVIDER_ID = 'fake';
export const FAKE_SIGNATURE_HEADER = 'x-fake-signature';

export function isProductionEnv(env: PaymentEnv): boolean {
  return env.NODE_ENV === 'production' || env.VERCEL_ENV === 'production';
}

if (isProductionEnv(process.env)) {
  throw new Error('fake_payment_provider_not_allowed_in_production');
}

const REF = /^[A-Za-z0-9_.:-]{1,200}$/;
export const MAX_AMOUNT = 9_999_999_999.99;

function isoOrNull(value: unknown): string | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string' || value.length > 40) return undefined;
  const t = Date.parse(value);
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
}

/** Sahte gövdeyi doğrular ve normalleştirir; geçersiz alan varsa null (hata ayrıntısı/gövde dışarı yazılmaz). */
export function normalizeFakeEvent(raw: unknown): NormalizedEvent | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const kind = o.kind as PaymentEventKind;
  if (typeof o.id !== 'string' || !REF.test(o.id)) return null;
  if (!PAYMENT_EVENT_KINDS.includes(kind)) return null;
  if (typeof o.subscription_ref !== 'string' || !REF.test(o.subscription_ref)) return null;
  const occurredAt = isoOrNull(o.occurred_at);
  const periodEnd = isoOrNull(o.period_end);
  if (!occurredAt || periodEnd === undefined) return null;
  if (kind === 'payment_succeeded' && !periodEnd) return null;
  const amount = o.amount === undefined || o.amount === null ? null : o.amount;
  // numeric(12,2): en çok 9.999.999.999,99 ve en çok 2 ondalık (taşma veritabanında kalıcı ret olurdu)
  if (amount !== null && (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0 || amount > MAX_AMOUNT || Math.round(amount * 100) / 100 !== amount)) return null;
  const currency = o.currency === undefined || o.currency === null ? null : o.currency;
  if (currency !== null && !PAYMENT_CURRENCIES.includes(currency as PaymentCurrency)) return null;
  return {
    provider: FAKE_PROVIDER_ID,
    providerEventId: o.id,
    kind,
    providerSubscriptionRef: o.subscription_ref,
    periodEnd,
    amount: amount as number | null,
    currency: currency as PaymentCurrency | null,
    occurredAt,
  };
}

export function createFakeProvider(env: PaymentEnv): PaymentProvider {
  if (isProductionEnv(env)) throw new Error('fake_payment_provider_not_allowed_in_production');
  const secret = env.PAYMENT_FAKE_SECRET ?? '';
  return {
    id: FAKE_PROVIDER_ID,
    capabilities: { subscription: true, cardStorage: false, retry: false, refund: true },
    isConfigured: () => (secret.length >= 32 ? { ok: true } : { ok: false, missing: ['PAYMENT_FAKE_SECRET'] }),
    createCheckout: async (input) => {
      if (secret.length < 32) return { disabled: true, reason: 'not_configured' };
      const url = new URL(input.returnUrl);
      url.searchParams.set('fake_checkout', '1');
      return { disabled: false, redirectUrl: url.toString() };
    },
    verifyAndParseWebhook: (rawBody: string, headers: Headers): WebhookParseResult => {
      const check = verifyHmacSha256({ rawBody, signature: headers.get(FAKE_SIGNATURE_HEADER), secret, maxBytes: MAX_WEBHOOK_BYTES });
      if (!check.ok) return { ok: false, status: check.reason === 'body_too_large' ? 413 : 401, error: 'invalid_signature' };
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawBody);
      } catch {
        return { ok: false, status: 400, error: 'invalid_payload' };
      }
      const event = normalizeFakeEvent(parsed);
      if (!event) return { ok: false, status: 400, error: 'invalid_payload' };
      return { ok: true, events: [event], payloadSha256: sha256Hex(rawBody) };
    },
    fetchSubscription: async () => null,
    cancelAtPeriodEnd: async () => ({ ok: true }),
  };
}
