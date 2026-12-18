/**
 * P6 · Varsayılan sürücü: çevrimiçi ödeme YOK. Ödeme formu kapalı, webhook 404, sağlayıcı sorgusu yok.
 * Abonelik konsoldan elle yönetilir (Platform › Organizasyon › Plan ve abonelik).
 */
import type { PaymentProvider } from '@/modules/billing/provider/types';

export const MANUAL_PROVIDER_ID = 'manual';

export function createManualProvider(): PaymentProvider {
  return {
    id: MANUAL_PROVIDER_ID,
    capabilities: { subscription: false, cardStorage: false, retry: false, refund: false },
    isConfigured: () => ({ ok: true }),
    createCheckout: async () => ({ disabled: true, reason: 'manual' }),
    verifyAndParseWebhook: () => ({ ok: false, status: 404, error: 'not_found' }),
    fetchSubscription: async () => null,
    cancelAtPeriodEnd: async () => ({ ok: false }),
  };
}
