/**
 * P6 · Ödeme bildirimi (webhook) işleyicisi — bağımlılıkları dışarıdan alır (birim testlenebilir; ağ yok).
 *
 *  1. Sağlayıcı seçili değilse (manual), adı eşleşmiyorsa, yapılandırma eksikse ya da veritabanı kilidi kapalıysa → 404
 *     (uç yokmuş gibi; gövde okunmaz).
 *  2. Gövde ham metin olarak en çok 64 KB okunur → aşarsa 413.
 *  3. İmza sabit zamanlı doğrulanır → geçersizse 401 ve veritabanına dokunulmaz.
 *  4. Her olay service_role ile platform_apply_payment_event'e verilir; kurum bizim eşlememizden bulunur.
 *  5. Aynı olay tekrar → 200 ('duplicate'). Geçici hata → 503 (sağlayıcı yeniden gönderir).
 *     Eşleşmeyen sağlayıcı referansı ('unknown_subscription') → 503: olay veritabanında payment_unmatched_events'e tekil
 *     yazılmıştır; sağlayıcı yeniden gönderdiğinde referans bağlanmışsa uygulanır (ödeme sessizce kaybolmaz).
 *     Kalıcı ret (geçersiz olay, tutar taşması: SQLSTATE 22xxx) → 200 'rejected' (sonsuz yeniden deneme yok).
 * Günlüğe yalnız sağlayıcı adı, olay kimliğinin SHA-256 özeti ve sonuç yazılır; gövde, başlık ve sır yazılmaz.
 */
import { MAX_WEBHOOK_BYTES, readBodyWithLimit, sha256Hex } from '@/modules/billing/webhook-signature';
import type { NormalizedEvent, PaymentProvider } from '@/modules/billing/provider/types';
import { MANUAL_PROVIDER_ID } from '@/modules/billing/provider/manual';

export type ApplyOutcome = { ok: true; result: string } | { ok: false; retryable: boolean };

/** Kalıcı ret: veri hatası sınıfı (SQLSTATE 22xxx) ya da bilinen geçersiz girdi kodları. Diğer her hata geçicidir. */
const PERMANENT = /invalid_event|invalid_occurred_at|invalid_period_end|invalid_payload_sha256|invalid_amount|subscription_ref_required|org_mismatch/;
export function isPermanentApplyError(error: { code?: string | null; message?: string | null; hint?: string | null }): boolean {
  if (typeof error.code === 'string' && /^22[0-9A-Z]{3}$/.test(error.code)) return true;
  return PERMANENT.test(`${error.message ?? ''} ${error.hint ?? ''}`);
}

export interface WebhookLogEntry {
  provider: string;
  eventIdSha256?: string;
  result: string;
}

export interface WebhookDeps {
  selectProvider(): Promise<{ provider: PaymentProvider; fallbackReason: string | null }>;
  /** platform_settings.accept_online_payments; okunamazsa false (güvenli kapanma). */
  onlineEnabled(): Promise<boolean>;
  apply(event: NormalizedEvent, payloadSha256: string): Promise<ApplyOutcome>;
  log?(entry: WebhookLogEntry): void;
}

const NO_STORE = { 'Cache-Control': 'no-store' };
const json = (body: unknown, status: number) => Response.json(body, { status, headers: NO_STORE });
export const notFound = () => new Response('Not Found', { status: 404, headers: NO_STORE });

export async function handlePaymentWebhook(request: Request, providerParam: string, deps: WebhookDeps): Promise<Response> {
  if (!/^[a-z][a-z0-9_]{1,30}$/.test(providerParam) || providerParam === MANUAL_PROVIDER_ID) return notFound();
  const selection = await deps.selectProvider();
  const provider = selection.provider;
  if (selection.fallbackReason !== null || provider.id === MANUAL_PROVIDER_ID || provider.id !== providerParam) return notFound();
  if (!provider.isConfigured().ok) return notFound();
  let enabled = false;
  try {
    enabled = (await deps.onlineEnabled()) === true;
  } catch {
    enabled = false;
  }
  if (!enabled) return notFound();

  const body = await readBodyWithLimit(request, MAX_WEBHOOK_BYTES);
  if (!body.ok) {
    deps.log?.({ provider: provider.id, result: body.reason === 'too_large' ? 'body_too_large' : 'body_unreadable' });
    return json({ error: body.reason === 'too_large' ? 'payload_too_large' : 'invalid_payload' }, body.reason === 'too_large' ? 413 : 400);
  }
  const parsed = provider.verifyAndParseWebhook(body.text, request.headers);
  if (!parsed.ok) {
    deps.log?.({ provider: provider.id, result: parsed.error });
    return parsed.status === 404 ? notFound() : json({ error: parsed.error }, parsed.status);
  }

  const results: string[] = [];
  for (const event of parsed.events) {
    if (event.provider !== provider.id) return json({ error: 'invalid_payload' }, 400);
    const outcome = await deps.apply(event, parsed.payloadSha256);
    const eventIdSha256 = sha256Hex(event.providerEventId);
    if (!outcome.ok) {
      deps.log?.({ provider: provider.id, eventIdSha256, result: outcome.retryable ? 'apply_failed' : 'apply_rejected' });
      // Kalıcı ret (geçersiz olay) 200 ile kapatılır: sağlayıcı aynı geçersiz olayı sonsuza dek göndermesin
      if (outcome.retryable) return json({ error: 'temporary_failure' }, 503);
      results.push('rejected');
      continue;
    }
    deps.log?.({ provider: provider.id, eventIdSha256, result: outcome.result });
    if (outcome.result === 'unknown_subscription') return json({ error: 'unmatched_subscription' }, 503);
    results.push(outcome.result);
  }
  return json({ ok: true, results }, 200);
}
