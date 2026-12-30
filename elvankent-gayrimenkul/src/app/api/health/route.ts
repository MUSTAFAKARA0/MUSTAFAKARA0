import { isSupabaseConfigured } from '@/lib/env';
import { createAnonClient } from '@/lib/supabase/server';
import { cachedFor, runCheck } from '@/modules/monitoring/health';

export const dynamic = 'force-dynamic';

/** Kısa aralıkla gelen istekler tek veritabanı okumasını paylaşır; izleme aralığından (5 dk) çok kısadır */
const CACHE_MS = 10_000;

const probe = cachedFor(CACHE_MS, async () => {
  const started = Date.now();
  const db = await runCheck(async () =>
    isSupabaseConfigured() ? createAnonClient().from('organizations').select('id', { head: true, count: 'exact' }).limit(1) : { error: 'not_configured' },
  );
  return { db, latencyMs: Date.now() - started, time: new Date().toISOString() };
});

/**
 * Uptime izleme (UptimeRobot, Better Stack, Vercel Checks...).
 * 200 → uygulama ve veritabanı erişilebilir; 503 → veritabanına ulaşılamıyor.
 * Gizli bilgi veya sürüm ayrıntısı döndürmez. `time` ve `latencyMs` son okumanındır (en çok 10 saniye önce).
 */
export async function GET() {
  const { db, latencyMs, time } = await probe();
  const ok = db === 'ok';
  return Response.json({ status: ok ? 'ok' : 'degraded', db, latencyMs, time }, { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
