// Gece temizliği: bir adım hata verince izleme kanalına tek bildirim gider; temiz çalışmada gitmez.
// Aynı iş günde bir ayrıntılı sağlık denetimini de yapar: bozuk bölüm tek bildirimdir, sağlıklıyken ses çıkmaz.
// Gerçek GET işleyicisi çağrılır; yalnız Supabase istemcisi, dosya deposu ve bildirim sahtedir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

const STUBS = {
  '@/lib/supabase/server': 'export const createServiceClient = () => globalThis.__temizlik.service, createAnonClient = () => globalThis.__temizlik.anon;',
  '@/lib/env': 'export const isSupabaseConfigured = () => true; export const publicEnv = {};',
  '@/modules/notifications/email': 'export const isEmailConfigured = () => globalThis.__temizlik.email;',
  '@/modules/monitoring/report': 'export const reportError = async (r) => { globalThis.__temizlik.reports.push(r); };',
  '@/modules/media/server': 'export const mediaFolderOf = () => null, pathsOwnedByOrg = () => true, queueItemIsSafe = () => true, removeMediaFiles = async () => ({ ok: true }), removeMediaFolder = async () => ({ ok: true });',
};
register(
  'data:text/javascript,' +
    encodeURIComponent(`const S = ${JSON.stringify(STUBS)};
export async function resolve(s, c, n) {
  if (S[s]) return { url: 'data:text/javascript,' + encodeURIComponent(S[s]), shortCircuit: true };
  return n(/^next\\/[a-z]+$/.test(s) ? s + '.js' : s, c);
}`),
);
process.env.CRON_SECRET = 'birim-test-sirri';
process.env.EMAIL_PROVIDER = 'resend';
const { GET } = await import('@/app/api/cron/media-cleanup/route');

const okuma = (error = null) => {
  const q = { select: () => q, limit: () => q, then: (ok, bad) => Promise.resolve({ data: [], error }).then(ok, bad) };
  return q;
};

/** failing: hata verecek veritabanı işlevleri; bozuk: sağlık denetiminde bozuk görünecek bölümler */
async function run(failing = [], { service = true, bozuk = [] } = {}) {
  const iletili = { code: 'XX000', message: 'gizli@example.test' };
  const rpc = async (fn) => (failing.includes(fn) ? { data: null, error: { code: 'XX000', message: 'gizli@example.test' } } : { data: fn === 'purge_old_audit_logs' ? 0 : [], error: null });
  globalThis.__temizlik = {
    reports: [],
    email: !bozuk.includes('email'),
    anon: { from: () => okuma(bozuk.includes('db') ? iletili : null) },
    service: service
      ? { rpc, from: () => okuma(), storage: { from: () => ({ remove: async () => ({ error: null }) }), getBucket: async () => ({ error: bozuk.includes('storage') ? iletili : null }) } }
      : null,
  };
  const error = console.error;
  console.error = () => {};
  try {
    const res = await GET(new Request('http://localhost/api/cron/media-cleanup', { headers: { authorization: 'Bearer birim-test-sirri' } }));
    return { status: res.status, reports: globalThis.__temizlik.reports };
  } finally {
    console.error = error;
  }
}

test('hangi adım hata verirse versin tek bildirim gider; hangi adım olduğu yazılır, veritabanı iletisi yazılmaz', async () => {
  for (const [failing, code] of [
    [['stale_media'], /stale_media_failed/],
    [['media_queue_claim'], /queue_claim_failed/],
    [['purge_old_audit_logs'], /audit_purge_failed/],
    [['present_purge'], /presentations_purge_failed/],
    [['media_stray_objects'], /media_stray_objects/],
    [['purge_old_audit_logs', 'present_purge'], /audit_purge_failed, presentations_purge_failed/],
  ]) {
    const { status, reports } = await run(failing);
    assert.equal(status, 500, failing.join());
    assert.equal(reports.length, 1, `${failing}: tek bildirim`);
    assert.match(reports[0].message, code);
    assert.equal(reports[0].source, 'cron');
    assert.ok(!JSON.stringify(reports).includes('gizli@example.test'));
  }
});

test('sunucu anahtarı yoksa bildirilir; temiz çalışmada bildirim gitmez', async () => {
  assert.match((await run([], { service: false })).reports[0].message, /service_role_missing/);
  assert.deepEqual(await run(), { status: 200, reports: [] });
});

test('günlük sağlık denetimi: bozuk bölümler tek bildirimde adıyla yazılır, temizliğin sonucu değişmez, ileti sızmaz', async () => {
  const { status, reports } = await run([], { bozuk: ['db', 'storage'] });
  assert.equal(status, 200);
  assert.deepEqual(reports.map((r) => [r.name, r.message]), [['HealthCheckFailed', 'Günlük sağlık denetiminde bozuk bölüm: db, storage']]);
  assert.ok(!JSON.stringify(reports).includes('gizli@example.test'));
  assert.deepEqual((await run([], { bozuk: ['email'] })).reports.map((r) => r.message), ['Günlük sağlık denetiminde bozuk bölüm: email']);
});
