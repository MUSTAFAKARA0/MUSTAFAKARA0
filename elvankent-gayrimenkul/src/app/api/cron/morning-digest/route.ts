import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { serverEnv } from '@/lib/server-env';
import { createServiceClient } from '@/lib/supabase/server';
import { sendEmail } from '@/modules/notifications/email';
import { buildMorningDigestEmail, digestIsEmpty, parseDigestCounts } from '@/modules/notifications/morning-digest';
import { reportError } from '@/modules/monitoring/report';
import { resolveSiteOnly } from '@/platform/features/site-only';
import { getTenant } from '@/platform/tenant/tenant';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * P2-C2 · Sabah özeti (zamanlanmış, günde bir kez; Vercel Cron, ücretsiz plan: saat içinde herhangi bir dakikada çalışır,
 * kesin saat garantisi yok). Yetki: CRON_SECRET (sabit zamanlı karşılaştırma). Ek emniyet: MORNING_DIGEST_ENABLED=1 değilse
 * hiçbir e-posta gönderilmez (varsayılan kapalı; canlıda sahibin onayıyla açılır).
 *
 * Akış (tekil ve eşzamanlılığa dayanıklı; kurallar veritabanında):
 *   digest_claim  → bugünün uygun satırları (kullanıcı + ofis + yerel gün başına tek satır; SKIP LOCKED), yerel 12:00 sonrası yok
 *   digest_compose→ yalnız sayılar, kullanıcının kendi yetkisiyle; uygunluk yeniden denetlenir
 *   sendEmail     → sağlayıcı tekillik anahtarı digest/<satır> (bütün denemelerde aynı: yarıda kalan gönderim ikinci e-posta üretmez);
 *                   geçici hatada sınırlı yeniden deneme
 *   digest_finish → sent / failed (en çok 3 deneme; sonraki çalıştırma ya da aynı çalıştırmanın ikinci turu) / skipped
 * Günlükte e-posta adresi, ad ya da sayı YAZILMAZ; yanıt yalnız toplamlar.
 */
function authorized(request: Request): boolean {
  const secret = serverEnv.cronSecret;
  if (!secret) return false;
  const a = Buffer.from(request.headers.get('authorization') ?? '');
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

const BATCH = 25;
const BUDGET_MS = 45_000;
const PASSES = 2; // aynı çalıştırmada başarısızlar için ikinci tur (en az 20 sn ara; en çok 3 deneme veritabanında)

type Totals = { claimed: number; sent: number; failed: number; skipped: number; empty: number; finishErrors: number };

const errorCode = (e: string | undefined) =>
  (e ?? 'unknown')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .slice(0, 40);

export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (process.env.MORNING_DIGEST_ENABLED !== '1') return NextResponse.json({ ok: true, disabled: true });
  const service = createServiceClient();
  if (!service) return NextResponse.json({ ok: false, error: 'not_configured' }, { status: 503 });
  const started = Date.now();
  const totals: Totals = { claimed: 0, sent: 0, failed: 0, skipped: 0, empty: 0, finishErrors: 0 };
  let budgetHit = false;
  // Bağlantılar özetin ait olduğu ofisin paneline gider (davet ve talep e-postalarıyla aynı kök: Tenant.panelBaseUrl);
  // NEXT_PUBLIC_SITE_URL varsayılan ofisin, yani diğer ofisler için BAŞKA bir müşterinin alan adıdır.
  // Adressiz ofiste KARAY_HOSTS tanımlıyken KARAYS alan adı kullanılır (canlıdaki yapılandırma)
  const panelRoots = new Map<string, string>();
  const panelRootFor = async (orgId: string): Promise<string | null> => {
    const known = panelRoots.get(orgId);
    if (known) return known;
    const { data: org, error } = await service.from('organizations').select('slug').eq('id', orgId).maybeSingle();
    if (error) console.error('[morning-digest] ofis okunamadı', { code: error.code });
    const tenant = org ? await getTenant(org.slug).catch(() => null) : null;
    if (tenant) panelRoots.set(orgId, tenant.panelBaseUrl);
    return tenant?.panelBaseUrl ?? null;
  };

  const siteOnlyOrgs = new Map<string, boolean>();
  /** null = okunamadı (geçici): gönderilmez, sonraki tura bırakılır */
  const siteOnlyFor = async (orgId: string): Promise<boolean | null> => {
    const known = siteOnlyOrgs.get(orgId);
    if (known !== undefined) return known;
    const res = await service.rpc('public_site_only', { p_org: orgId });
    const value = resolveSiteOnly(res);
    if (res.error && value) return null;
    siteOnlyOrgs.set(orgId, value);
    return value;
  };

  for (let pass = 0; pass < PASSES; pass++) {
    for (;;) {
      if (Date.now() - started > BUDGET_MS) {
        budgetHit = true;
        break;
      }
      const { data: runs, error } = await service.rpc('digest_claim', { p_limit: BATCH });
      if (error) {
        // Eski şema (CD uygulanmamış): sessizce atla
        if (['PGRST202', '42883', '42P01'].includes(error.code ?? '')) return NextResponse.json({ ok: true, skipped: 'schema' });
        void reportError({
          kind: 'server',
          name: 'DigestClaimError',
          message: `claim: ${error.code ?? 'error'}`,
          path: '/api/cron/morning-digest',
          method: 'GET',
          routePath: '/api/cron/morning-digest',
          routeType: 'route',
          source: 'cron',
        });
        return NextResponse.json({ ok: false, error: 'claim_failed' }, { status: 500 });
      }
      if (!runs || runs.length === 0) break;
      totals.claimed += runs.length;
      for (const run of runs) {
        const finish = async (status: 'sent' | 'failed' | 'skipped', code?: string, counts?: Record<string, number>) => {
          const r = await service.rpc('digest_finish', { p_run: run.run_id, p_status: status, p_error: code ?? null, p_counts: counts ?? null });
          // Kayıt kapanamadıysa (satır 10 dk sonra yeniden alınır; aynı tekillik anahtarıyla sağlayıcı ikinci e-postayı göndermez)
          if (r.error || r.data !== true) totals.finishErrors++;
        };
        // "Yalnız site ve ilan" kipinde müşteri özeti gönderilmez
        const siteOnly = await siteOnlyFor(run.organization_id);
        if (siteOnly !== false) {
          await finish(siteOnly ? 'skipped' : 'failed', siteOnly ? 'site_only' : 'site_only_check');
          if (siteOnly) totals.skipped++;
          else totals.failed++;
          continue;
        }
        const composed = await service.rpc('digest_compose', { p_run: run.run_id });
        const counts = composed.error ? null : parseDigestCounts(composed.data);
        if (!counts) {
          await finish(composed.error ? 'failed' : 'skipped', composed.error ? 'compose_error' : 'not_eligible');
          if (composed.error) totals.failed++;
          else totals.skipped++;
          continue;
        }
        const numbers = {
          overdue_tasks: counts.overdue_tasks,
          today_tasks: counts.today_tasks,
          today_appointments: counts.today_appointments,
          new_leads: counts.new_leads,
          follow_ups: counts.follow_ups,
          priority_tasks: counts.priority_tasks,
        };
        if (digestIsEmpty(counts)) {
          await finish('skipped', 'nothing_today', numbers);
          totals.empty++;
          continue;
        }
        const user = await service.auth.admin.getUserById(run.user_id);
        const email = user.data.user?.email_confirmed_at ? user.data.user.email : null;
        if (!email) {
          await finish('skipped', 'no_verified_email');
          totals.skipped++;
          continue;
        }
        const panelRoot = await panelRootFor(run.organization_id);
        if (!panelRoot) {
          // Geçici okuma hatası: yanlış adresle göndermek yerine sonraki tura bırakılır (en çok 3 deneme)
          await finish('failed', 'panel_address');
          totals.failed++;
          continue;
        }
        const message = buildMorningDigestEmail(counts, { siteUrl: panelRoot, localDate: run.local_date });
        const res = await sendEmail({ ...message, to: [email] }, { idempotencyKey: `digest/${run.run_id}`, retries: 1 });
        if (res.ok) {
          await finish('sent', undefined, numbers);
          totals.sent++;
        } else {
          // Yapılandırma eksikse yeniden deneme anlamsız: atlanır (sayılır); geçici hata: failed (sonraki tur / çalıştırma)
          await finish(res.skipped ? 'skipped' : 'failed', errorCode(res.error), numbers);
          if (res.skipped) totals.skipped++;
          else totals.failed++;
        }
      }
    }
    if (budgetHit || totals.failed === 0 || pass === PASSES - 1) break;
    // Başarısızlar en az 20 sn sonra yeniden alınabilir (veritabanı kuralı); bütçe yetiyorsa bekleyip ikinci tur
    if (Date.now() - started + 22_000 > BUDGET_MS) break;
    await new Promise((r) => setTimeout(r, 21_000));
  }
  if (totals.finishErrors > 0)
    void reportError({
      kind: 'server',
      name: 'DigestFinishError',
      message: `finish: ${totals.finishErrors}`,
      path: '/api/cron/morning-digest',
      method: 'GET',
      routePath: '/api/cron/morning-digest',
      routeType: 'route',
      source: 'cron',
    });
  return NextResponse.json({ ok: true, ...totals, budgetHit });
}
