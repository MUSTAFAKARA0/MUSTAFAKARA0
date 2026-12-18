/**
 * P6 · Ödeme sağlayıcısı seçimi — GÜVENLİ KAPANMA (fail-closed).
 *
 *  - PAYMENT_PROVIDER boş, 'none', 'manual' ya da bilinmeyen bir değer → manual (çevrimiçi ödeme yok).
 *  - Bu aşamada gerçek sürücü YOKTUR: 'iyzico' dahil her gerçek sağlayıcı adı → manual ('not_implemented').
 *  - 'fake' İZİN LİSTESİYLE: NODE_ENV=test ya da (NODE_ENV=development ve PAYMENT_FAKE_E2E=1); ayrıca VERCEL_ENV tanımsız
 *    ya da 'development' (Vercel preview / production'da asla). Sır eksikse → manual.
 *    Sahte sürücü dinamik içe aktarılır: izin yoksa modül hiç yüklenmez.
 *  - Seçilen sürücünün yapılandırması eksikse (anahtar yok) → manual; gerekçede yalnız anahtar ADI bulunur.
 *  - İkinci kilit veritabanındadır: platform_settings.accept_online_payments (varsayılan false). Biri kapalıysa ödeme kapalı.
 */
import { createManualProvider, MANUAL_PROVIDER_ID } from '@/modules/billing/provider/manual';
import type { PaymentEnv, PaymentProvider } from '@/modules/billing/provider/types';

export type FallbackReason = 'not_selected' | 'unknown_provider' | 'not_implemented' | 'fake_not_allowed' | 'not_configured';

export interface ProviderSelection {
  provider: PaymentProvider;
  /** İstenen ad (küçük harf; yalnız [a-z0-9_] — değer yansıtılmaz). */
  requested: string;
  fallbackReason: FallbackReason | null;
  /** Yapılandırma eksikse eksik anahtar adları (değer yok). */
  missing: readonly string[];
}

/** Gerçek sağlayıcı adları; sürücüleri sonraki aşamada yazılır. */
const NOT_IMPLEMENTED = new Set(['iyzico']);

export function isFakeAllowed(env: PaymentEnv): boolean {
  const vercel = env.VERCEL_ENV ?? '';
  if (vercel !== '' && vercel !== 'development') return false;
  if (env.NODE_ENV === 'test') return true;
  return env.NODE_ENV === 'development' && env.PAYMENT_FAKE_E2E === '1';
}

function manual(requested: string, fallbackReason: FallbackReason | null, missing: readonly string[] = []): ProviderSelection {
  return { provider: createManualProvider(), requested, fallbackReason, missing };
}

export async function selectPaymentProvider(env: PaymentEnv = process.env): Promise<ProviderSelection> {
  const raw = (env.PAYMENT_PROVIDER ?? '').trim().toLowerCase();
  const requested = /^[a-z0-9_]{1,30}$/.test(raw) ? raw : raw ? 'invalid' : '';
  if (!raw || raw === 'none' || raw === MANUAL_PROVIDER_ID) return manual(requested, raw && raw !== 'none' ? null : 'not_selected');
  if (NOT_IMPLEMENTED.has(raw)) return manual(requested, 'not_implemented');
  if (raw === 'fake') {
    if (!isFakeAllowed(env)) return manual(requested, 'fake_not_allowed');
    const { createFakeProvider } = await import('@/modules/billing/provider/fake');
    const provider = createFakeProvider(env);
    const config = provider.isConfigured();
    if (!config.ok) return manual(requested, 'not_configured', config.missing);
    return { provider, requested, fallbackReason: null, missing: [] };
  }
  return manual(requested, 'unknown_provider');
}

/** Çevrimiçi ödeme yalnız İKİ kilit açıkken açıktır: yapılandırılmış gerçek (manual dışı) sürücü + veritabanı bayrağı true. */
export function onlinePaymentsOpen(selection: ProviderSelection, dbFlag: unknown): boolean {
  return selection.provider.id !== MANUAL_PROVIDER_ID && selection.fallbackReason === null && selection.provider.isConfigured().ok && dbFlag === true;
}
