import 'server-only';
import { isSupabaseConfigured } from '@/lib/env';
import { serverEnv } from '@/lib/server-env';
import { createAnonClient, createServiceClient } from '@/lib/supabase/server';
import { MEDIA_BUCKETS } from '@/modules/media/variants';
import { runChecks } from '@/modules/monitoring/health';
import { isEmailConfigured } from '@/modules/notifications/email';

const NOT_CONFIGURED = { error: 'not_configured' };

/**
 * Ayrıntılı sağlık denetimi: /api/health/ayrinti ve gece işi aynı denetimi kullanır. Sonuç yalnız "ok" / "error"dır.
 *   db         veritabanı herkese açık anahtarla yanıt veriyor
 *   serverKey  sunucu anahtarı geçerli: ziyaretçiye kapalı bir tablo okunabiliyor
 *   storage    dosya kovaları erişilebilir
 *   email      gönderim ayarı tam (ileti gönderilmez)
 */
export function detailedHealth() {
  const service = createServiceClient();
  return runChecks({
    db: async () => (isSupabaseConfigured() ? createAnonClient().from('organizations').select('id', { head: true, count: 'exact' }).limit(1) : NOT_CONFIGURED),
    serverKey: async () => (service ? service.from('audit_logs').select('id').limit(1) : NOT_CONFIGURED),
    storage: async () => {
      if (!service) return NOT_CONFIGURED;
      const buckets = await Promise.all([MEDIA_BUCKETS.originals, MEDIA_BUCKETS.public, MEDIA_BUCKETS.branding].map((name) => service.storage.getBucket(name)));
      return buckets.find((b) => b.error) ?? { error: null };
    },
    // 'log' yalnız geliştirme içindir: e-posta göndermez
    email: async () => (isEmailConfigured() && serverEnv.email.provider !== 'log' ? { error: null } : NOT_CONFIGURED),
  });
}
