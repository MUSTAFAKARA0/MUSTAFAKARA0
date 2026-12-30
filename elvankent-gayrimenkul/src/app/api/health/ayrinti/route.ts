import { hasCronSecret } from '@/lib/cron-auth';
import { isSupabaseConfigured } from '@/lib/env';
import { serverEnv } from '@/lib/server-env';
import { createAnonClient, createServiceClient } from '@/lib/supabase/server';
import { MEDIA_BUCKETS } from '@/modules/media/variants';
import { runChecks } from '@/modules/monitoring/health';
import { isEmailConfigured } from '@/modules/notifications/email';

export const dynamic = 'force-dynamic';

const NOT_CONFIGURED = { error: 'not_configured' };

/**
 * Ayrıntılı sağlık denetimi. Yalnız `Authorization: Bearer CRON_SECRET` ile yanıt verir (zamanlı işlerin anahtarı; ek ayar yok).
 * Her bölüm ayrı ayrı "ok" ya da "error"dır; değer, anahtar ve hata iletisi dönmez. Hepsi iyiyse 200, biri bozuksa 503.
 *   db         veritabanı herkese açık anahtarla yanıt veriyor
 *   serverKey  sunucu anahtarı geçerli: ziyaretçiye kapalı bir tablo okunabiliyor
 *   storage    dosya kovaları erişilebilir
 *   email      gönderim ayarı tam (ileti gönderilmez)
 */
export async function GET(request: Request) {
  if (!hasCronSecret(request)) return new Response('Unauthorized', { status: 401, headers: { 'Cache-Control': 'no-store' } });
  const service = createServiceClient();
  const { ok, checks } = await runChecks({
    db: async () => (isSupabaseConfigured() ? createAnonClient().from('organizations').select('id', { head: true, count: 'exact' }).limit(1) : NOT_CONFIGURED),
    serverKey: async () => (service ? service.from('platform_settings').select('id').limit(1) : NOT_CONFIGURED),
    storage: async () => {
      if (!service) return NOT_CONFIGURED;
      const buckets = await Promise.all([MEDIA_BUCKETS.originals, MEDIA_BUCKETS.public, MEDIA_BUCKETS.branding].map((name) => service.storage.getBucket(name)));
      return buckets.find((b) => b.error) ?? { error: null };
    },
    // 'log' yalnız geliştirme içindir: e-posta göndermez
    email: async () => (isEmailConfigured() && serverEnv.email.provider !== 'log' ? { error: null } : NOT_CONFIGURED),
  });
  return Response.json({ status: ok ? 'ok' : 'degraded', checks, time: new Date().toISOString() }, { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
