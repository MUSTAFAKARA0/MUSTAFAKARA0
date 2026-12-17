import { handlePaymentWebhook, notFound } from '@/modules/billing/webhook';

/**
 * P6 · Ödeme sağlayıcısı bildirimi (webhook). Çevrimiçi ödeme kapalıyken (varsayılan: PAYMENT_PROVIDER yok ya da
 * platform_settings.accept_online_payments = false) her istek 404 döner; gövde okunmaz, veritabanına yazılmaz.
 * POST dışındaki her metot da 404 (uç yokmuş gibi; 405 ile varlığı sezdirilmez). Ayrıntı: src/modules/billing/webhook.ts.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: RouteContext<'/api/odeme/bildirim/[provider]'>) {
  const { provider } = await params;
  // Sunucu bağımlılıkları (service_role istemcisi) yalnız POST'ta yüklenir
  const { createWebhookDeps } = await import('@/modules/billing/webhook-server');
  return handlePaymentWebhook(request, provider, createWebhookDeps());
}

export function GET() {
  return notFound();
}
export const HEAD = GET;
export const PUT = GET;
export const PATCH = GET;
export const DELETE = GET;
export const OPTIONS = GET;
