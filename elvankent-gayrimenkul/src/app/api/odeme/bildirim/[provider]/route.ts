import { handlePaymentWebhook, notFound } from '@/modules/billing/webhook';
import { createWebhookDeps } from '@/modules/billing/webhook-server';

/**
 * P6 · Ödeme sağlayıcısı bildirimi (webhook). Çevrimiçi ödeme kapalıyken (varsayılan: PAYMENT_PROVIDER yok ya da
 * platform_settings.accept_online_payments = false) her istek 404 döner; gövde okunmaz, veritabanına yazılmaz.
 * Ayrıntı: src/modules/billing/webhook.ts.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: RouteContext<'/api/odeme/bildirim/[provider]'>) {
  const { provider } = await params;
  return handlePaymentWebhook(request, provider, createWebhookDeps());
}

export function GET() {
  return notFound();
}
