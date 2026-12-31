import { hasCronSecret } from '@/lib/cron-auth';
import { detailedHealth } from '@/modules/monitoring/detailed';

export const dynamic = 'force-dynamic';

/**
 * Ayrıntılı sağlık denetimi. Yalnız `Authorization: Bearer CRON_SECRET` ile yanıt verir (zamanlı işlerin anahtarı; ek ayar yok).
 * Her bölüm ayrı ayrı "ok" ya da "error"dır; değer, anahtar ve hata iletisi dönmez. Hepsi iyiyse 200, biri bozuksa 503.
 * Bölümler: src/modules/monitoring/detailed.ts. Aynı denetim gece işinde günde bir kendiliğinden çalışır.
 */
export async function GET(request: Request) {
  if (!hasCronSecret(request)) return new Response('Unauthorized', { status: 401, headers: { 'Cache-Control': 'no-store' } });
  const { ok, checks } = await detailedHealth();
  return Response.json({ status: ok ? 'ok' : 'degraded', checks, time: new Date().toISOString() }, { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
