/**
 * P6 · Sağlayıcıdan bağımsız ödeme arayüzü. Kart verisi bize hiç gelmez: ödeme sağlayıcının barındırdığı formda alınır.
 * Sağlayıcı seçimi registry.ts'tedir (güvenli kapanma: eksik/bilinmeyen → manual). Gerçek sağlayıcı sürücüsü (iyzico) bu
 * aşamada YOKTUR; yalnız `manual` (varsayılan) ve `fake` (yalnız test) vardır.
 */

/** Veritabanındaki public.payment_event_kind ile birebir (supabase/pending/20270531000001_payment_provider.sql). */
export const PAYMENT_EVENT_KINDS = ['payment_succeeded', 'payment_failed', 'payment_pending', 'subscription_cancelled', 'refund'] as const;
export type PaymentEventKind = (typeof PAYMENT_EVENT_KINDS)[number];

export const PAYMENT_CURRENCIES = ['TRY', 'USD', 'EUR'] as const;
export type PaymentCurrency = (typeof PAYMENT_CURRENCIES)[number];

/** Sağlayıcı olayının normalleştirilmiş hali. Kurum kimliği YOKTUR: kurum bizim tablomuzdaki referans eşlemesiyle bulunur. */
export interface NormalizedEvent {
  provider: string;
  /** Tekillik anahtarı (sağlayıcı + olay kimliği). */
  providerEventId: string;
  kind: PaymentEventKind;
  providerSubscriptionRef: string;
  /** ISO zaman; başarılı ödemede zorunlu. */
  periodEnd: string | null;
  amount: number | null;
  currency: PaymentCurrency | null;
  /** Sağlayıcıdaki olay zamanı (ISO); sıra denetimi buna göre yapılır. */
  occurredAt: string;
}

/** Yapılandırma denetimi. Gerekçe yalnız eksik anahtarın ADINI taşır, değerini asla. */
export type ConfigCheck = { ok: true } | { ok: false; missing: readonly string[] };

export interface ProviderCapabilities {
  subscription: boolean;
  cardStorage: boolean;
  retry: boolean;
  refund: boolean;
}

export interface CheckoutInput {
  orgId: string;
  planId: string;
  period: 'monthly' | 'yearly';
  returnUrl: string;
}

export type CheckoutResult = { disabled: true; reason: 'manual' | 'not_configured' } | { disabled: false; redirectUrl: string };

export type WebhookParseResult =
  | { ok: false; status: 400 | 401 | 404 | 413; error: string }
  | { ok: true; events: NormalizedEvent[]; payloadSha256: string };

export interface ProviderSubscriptionState {
  ref: string;
  status: 'active' | 'past_due' | 'cancelled' | 'unknown';
  periodEnd: string | null;
}

export interface PaymentProvider {
  readonly id: string;
  readonly capabilities: ProviderCapabilities;
  isConfigured(): ConfigCheck;
  createCheckout(input: CheckoutInput): Promise<CheckoutResult>;
  /** Ham gövde + başlıklar. İmza geçersizse veritabanına hiç gidilmez. */
  verifyAndParseWebhook(rawBody: string, headers: Headers): WebhookParseResult;
  /** Kritik geçişlerde durumu sağlayıcıdan yeniden sorgulamak için (D-09 #3). */
  fetchSubscription(ref: string): Promise<ProviderSubscriptionState | null>;
  cancelAtPeriodEnd(ref: string): Promise<{ ok: boolean }>;
}

export type PaymentEnv = Readonly<Record<string, string | undefined>>;
