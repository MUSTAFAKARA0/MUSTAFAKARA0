// Sağlık uçları: ayrıntılı denetim anahtarsız yanıt vermez, bölümleri ayrı ayrı bildirir, iç ayrıntı sızdırmaz.
// Gerçek GET işleyicileri çağrılır; yalnız Supabase istemcisi ve e-posta ayarı sahtedir.
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { cachedFor, runCheck } from '../../src/modules/monitoring/health.ts';

const STUBS = {
  '@/lib/supabase/server': 'export const createAnonClient = () => globalThis.__saglik.anon(), createServiceClient = () => globalThis.__saglik.service();',
  '@/lib/env': 'export const isSupabaseConfigured = () => true; export const publicEnv = {};',
  '@/modules/notifications/email': 'export const isEmailConfigured = () => globalThis.__saglik.email;',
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
const { GET } = await import('@/app/api/health/ayrinti/route');
const { GET: health } = await import('@/app/api/health/route');

const LEAK = { message: 'gizli-iç-ileti', code: 'XX000' };
const query = (error) => {
  const q = { select: () => q, limit: () => q, abortSignal: () => q, then: (ok, bad) => Promise.resolve({ data: [], error }).then(ok, bad) };
  return q;
};
let state;
let reads;
beforeEach(() => {
  reads = 0;
  state = { db: null, key: null, bucket: null };
  globalThis.__saglik = {
    email: true,
    anon: () => ({ from: () => (reads++, query(state.db)) }),
    service: () => ({ from: () => query(state.key), storage: { getBucket: async (name) => ({ error: name === 'media' ? state.bucket : null }) } }),
  };
});
const call = async (authorization = 'Bearer birim-test-sirri') => {
  const res = await GET(new Request('http://localhost/api/health/ayrinti', { headers: authorization ? { authorization } : {} }));
  const text = await res.text();
  return { status: res.status, text, checks: res.status === 401 ? null : JSON.parse(text).checks };
};

describe('ayrıntılı sağlık', () => {
  test('anahtarsız ya da yanlış anahtarlı istek reddedilir ve hiçbir denetim çalışmaz', async () => {
    for (const auth of [null, 'Bearer yanlis', 'birim-test-sirri']) {
      const res = await call(auth);
      assert.equal(res.status, 401);
      assert.equal(res.text, 'Unauthorized');
    }
    assert.equal(reads, 0);
  });

  test('her bölüm ayrı bildirilir; biri bozuksa 503, ötekiler iyi kalır; hata ayrıntısı yazılmaz', async () => {
    const good = { db: 'ok', serverKey: 'ok', storage: 'ok', email: 'ok' };
    assert.deepEqual(await call().then((r) => [r.status, r.checks]), [200, good]);
    for (const [name, breakIt] of [
      ['db', () => (state.db = LEAK)],
      ['serverKey', () => (state.key = LEAK)],
      ['storage', () => (state.bucket = LEAK)],
      ['email', () => (globalThis.__saglik.email = false)],
    ]) {
      state = { db: null, key: null, bucket: null };
      globalThis.__saglik.email = true;
      breakIt();
      const res = await call();
      assert.deepEqual([res.status, res.checks], [503, { ...good, [name]: 'error' }], name);
      assert.doesNotMatch(res.text, /gizli|XX000|media|birim-test/, name);
    }
  });

  test('sunucu anahtarı yoksa anahtar ve depo bozuk görünür, uç çökmez', async () => {
    globalThis.__saglik.service = () => null;
    const res = await call();
    assert.deepEqual([res.status, res.checks], [503, { db: 'ok', serverKey: 'error', storage: 'error', email: 'ok' }]);
  });

  test('yanıt vermeyen ya da fırlatan bölüm "error" olur, beklemez', async () => {
    assert.equal(await runCheck(() => new Promise(() => {}), 20), 'error');
    assert.equal(await runCheck(() => { throw new Error('x'); }), 'error');
  });
});

describe('açık sağlık adresi', () => {
  test('kısa aralıkla ve aynı anda gelen istekler tek veritabanı okuması yapar; yanıt biçimi aynı', async () => {
    const [a, b] = await Promise.all([health(), health()]);
    const c = await health();
    assert.equal(reads, 1);
    const bodies = await Promise.all([a, b, c].map((r) => r.json()));
    assert.deepEqual(Object.keys(bodies[0]), ['status', 'db', 'latencyMs', 'time']);
    assert.deepEqual([a.status, bodies[0].status, bodies[0].db], [200, 'ok', 'ok']);
    assert.deepEqual(bodies[2], bodies[0]);
    assert.equal(a.headers.get('cache-control'), 'no-store');
  });

  test('süre dolunca yeniden okunur; bozuk sonuç da yalnız o süre saklanır', async () => {
    let now = 0;
    let runs = 0;
    const read = cachedFor(10_000, async () => ++runs, () => now);
    assert.deepEqual([await read(), await read()], [1, 1]);
    now = 9_999;
    assert.equal(await read(), 1);
    now = 10_000;
    assert.equal(await read(), 2);
  });
});
