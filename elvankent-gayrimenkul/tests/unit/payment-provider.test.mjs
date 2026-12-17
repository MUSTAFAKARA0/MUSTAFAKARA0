/**
 * P6-1 · Ödeme sağlayıcısı çekirdeği (birim; ağ ve veritabanı yok).
 *
 *   PU-01  sağlayıcı seçimi güvenli kapanır: boş / none / bilinmeyen / gerçek ama yazılmamış (iyzico) / sırsız → manual
 *   PU-02  sahte sürücü production'da yüklenemez (ayrı süreçte NODE_ENV / VERCEL_ENV = production) ve seçilemez
 *   PU-03  manual sürücü: ödeme formu kapalı, webhook 404; iki kilit (sürücü + veritabanı bayrağı) birlikte açık olmalı
 *   PU-04  imza: doğru / yanlış / eksik başlık / bozuk biçim / boyut sınırı / sır eksik; sabit zamanlı karşılaştırma
 *   PU-05  sır sızmaz: sonuçlarda, yanıtlarda ve günlükte sır, imza ve ham gövde yok; NEXT_PUBLIC_ ödeme anahtarı yok
 *   PU-06  webhook işleyicisi: kapalıyken 404 (gövde okunmaz), yanlış imza 401 (uygulama çağrılmaz), boyut 413,
 *          tekrar → 200 'duplicate', geçici hata 503, kalıcı ret 200
 *   PU-07  sahte gövde doğrulaması: eksik/bozuk alan reddedilir; kurum kimliği gövdeden alınmaz
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { onlinePaymentsOpen, selectPaymentProvider, isFakeAllowed } from '@/modules/billing/provider/registry';
import { createManualProvider } from '@/modules/billing/provider/manual';
import { createFakeProvider, normalizeFakeEvent, FAKE_SIGNATURE_HEADER } from '@/modules/billing/provider/fake';
import { MAX_WEBHOOK_BYTES, readBodyWithLimit, sha256Hex, verifyHmacSha256 } from '@/modules/billing/webhook-signature';
import { handlePaymentWebhook } from '@/modules/billing/webhook';

const root = new URL('../../', import.meta.url).pathname;
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const SECRET = 'fake-secret-0123456789abcdef0123456789abcdef';
const TEST_ENV = { NODE_ENV: 'test', PAYMENT_PROVIDER: 'fake', PAYMENT_FAKE_SECRET: SECRET };
const sign = (body, secret = SECRET) => createHmac('sha256', secret).update(body, 'utf8').digest('hex');
const event = (extra = {}) => ({
  id: 'evt_1', kind: 'payment_succeeded', subscription_ref: 'fsub_1', period_end: new Date(Date.now() + 30 * 86_400_000).toISOString(),
  occurred_at: new Date(Date.now() - 60_000).toISOString(), amount: 100, currency: 'TRY', ...extra,
});

describe('PU-01 sağlayıcı seçimi güvenli kapanır', () => {
  const cases = [
    ['tanımsız', {}, 'not_selected'],
    ['boş', { PAYMENT_PROVIDER: '' }, 'not_selected'],
    ['boşluk', { PAYMENT_PROVIDER: '   ' }, 'not_selected'],
    ['none', { PAYMENT_PROVIDER: 'none' }, 'not_selected'],
    ['NONE', { PAYMENT_PROVIDER: 'NONE' }, 'not_selected'],
    ['manual', { PAYMENT_PROVIDER: 'manual' }, null],
    ['bilinmeyen', { PAYMENT_PROVIDER: 'stripe' }, 'unknown_provider'],
    ['geçersiz karakter', { PAYMENT_PROVIDER: 'fa ke;rm' }, 'unknown_provider'],
    ['iyzico (sürücü bu aşamada yok)', { PAYMENT_PROVIDER: 'iyzico', IYZICO_API_KEY: 'k', IYZICO_SECRET_KEY: 's', IYZICO_BASE_URL: 'https://x' }, 'not_implemented'],
    ['fake, test dışı ortam', { PAYMENT_PROVIDER: 'fake', PAYMENT_FAKE_SECRET: SECRET }, 'fake_not_allowed'],
    ['fake, NODE_ENV=development (E2E bayrağı yok)', { NODE_ENV: 'development', PAYMENT_PROVIDER: 'fake', PAYMENT_FAKE_SECRET: SECRET }, 'fake_not_allowed'],
    ['fake, sır yok', { NODE_ENV: 'test', PAYMENT_PROVIDER: 'fake' }, 'not_configured'],
    ['fake, kısa sır', { NODE_ENV: 'test', PAYMENT_PROVIDER: 'fake', PAYMENT_FAKE_SECRET: 'kisa' }, 'not_configured'],
    ['fake, production', { NODE_ENV: 'production', PAYMENT_PROVIDER: 'fake', PAYMENT_FAKE_SECRET: SECRET }, 'fake_not_allowed'],
    ['fake, Vercel production + E2E bayrağı', { NODE_ENV: 'test', VERCEL_ENV: 'production', PAYMENT_FAKE_E2E: '1', PAYMENT_PROVIDER: 'fake', PAYMENT_FAKE_SECRET: SECRET }, 'fake_not_allowed'],
  ];
  for (const [name, env, reason] of cases) {
    test(`${name} → manual (${reason ?? 'açıkça seçildi'})`, async () => {
      const s = await selectPaymentProvider(env);
      assert.equal(s.provider.id, 'manual');
      assert.equal(s.fallbackReason, reason);
      assert.equal(onlinePaymentsOpen(s, true), false, 'manual ile çevrimiçi ödeme açılamaz');
    });
  }
  test('eksik yapılandırmada gerekçe yalnız anahtar ADI; değer ve istenen ham metin yansıtılmaz', async () => {
    const s = await selectPaymentProvider({ NODE_ENV: 'test', PAYMENT_PROVIDER: 'fake', PAYMENT_FAKE_SECRET: 'gizli-kisa-deger' });
    assert.deepEqual(s.missing, ['PAYMENT_FAKE_SECRET']);
    assert.doesNotMatch(JSON.stringify({ ...s, provider: s.provider.id }), /gizli-kisa-deger/);
    const odd = await selectPaymentProvider({ PAYMENT_PROVIDER: '<script>gizli</script>' });
    assert.equal(odd.requested, 'invalid');
  });
  test('fake yalnız test / E2E ortamında, sırla seçilir', async () => {
    assert.equal(isFakeAllowed({ NODE_ENV: 'test' }), true);
    assert.equal(isFakeAllowed({ NODE_ENV: 'development', PAYMENT_FAKE_E2E: '1' }), true);
    assert.equal(isFakeAllowed({ NODE_ENV: 'development' }), false);
    assert.equal(isFakeAllowed({ NODE_ENV: 'production', PAYMENT_FAKE_E2E: '1' }), false);
    assert.equal(isFakeAllowed({ NODE_ENV: 'test', VERCEL_ENV: 'production' }), false);
    const s = await selectPaymentProvider(TEST_ENV);
    assert.equal(s.provider.id, 'fake');
    assert.equal(s.fallbackReason, null);
    assert.equal(onlinePaymentsOpen(s, true), true);
  });
});

describe('PU-02 sahte sürücü production\'da yüklenemez', () => {
  const run = (env, code) => spawnSync(process.execPath, ['--import', './tests/unit/register-alias.mjs', '--conditions=react-server', '--input-type=module', '-e', code], {
    cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH, ...env }, timeout: 30_000,
  });
  for (const env of [{ NODE_ENV: 'production' }, { VERCEL_ENV: 'production' }, { NODE_ENV: 'test', VERCEL_ENV: 'production' }]) {
    test(`modül değerlendirilirken hata: ${JSON.stringify(env)}`, () => {
      const r = run(env, "await import('@/modules/billing/provider/fake'); console.log('YUKLENDI');");
      assert.notEqual(r.status, 0, 'sahte sürücü production ortamında yüklendi');
      assert.doesNotMatch(r.stdout, /YUKLENDI/);
      assert.match(r.stderr, /fake_payment_provider_not_allowed_in_production/);
    });
  }
  test('production\'da PAYMENT_PROVIDER=fake: registry sahte modülü HİÇ yüklemeden manual döner', () => {
    const code = "const { selectPaymentProvider } = await import('@/modules/billing/provider/registry'); const s = await selectPaymentProvider(process.env); console.log(JSON.stringify([s.provider.id, s.fallbackReason]));";
    const r = run({ NODE_ENV: 'production', PAYMENT_PROVIDER: 'fake', PAYMENT_FAKE_E2E: '1', PAYMENT_FAKE_SECRET: SECRET }, code);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), JSON.stringify(['manual', 'fake_not_allowed']));
  });
  test('registry sahte sürücüyü statik içe aktarmaz; uygulama kodu fake.ts\'i yalnız registry üzerinden kullanır', () => {
    assert.doesNotMatch(read('src/modules/billing/provider/registry.ts'), /^import[^;]*provider\/fake/m);
    const files = [];
    const walk = (d) => { for (const f of readdirSync(path.join(root, d))) { const p = `${d}/${f}`; if (statSync(path.join(root, p)).isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(f)) files.push(p); } };
    walk('src');
    const users = files.filter((f) => /provider\/fake['"]/.test(read(f))).sort();
    assert.deepEqual(users, ['src/modules/billing/provider/registry.ts']);
  });
  test('createFakeProvider production ortam nesnesiyle de reddeder', () => {
    assert.throws(() => createFakeProvider({ NODE_ENV: 'production', PAYMENT_FAKE_SECRET: SECRET }), /not_allowed_in_production/);
    assert.throws(() => createFakeProvider({ VERCEL_ENV: 'production', PAYMENT_FAKE_SECRET: SECRET }), /not_allowed_in_production/);
  });
});

describe('PU-03 manual sürücü ve iki kilit', () => {
  test('ödeme formu kapalı, webhook 404, sağlayıcı sorgusu yok', async () => {
    const m = createManualProvider();
    assert.deepEqual(await m.createCheckout({ orgId: 'o', planId: 'p', period: 'monthly', returnUrl: 'https://x.test/' }), { disabled: true, reason: 'manual' });
    assert.deepEqual(m.verifyAndParseWebhook('{}', new Headers()), { ok: false, status: 404, error: 'not_found' });
    assert.equal(await m.fetchSubscription('r'), null);
    assert.deepEqual(Object.values(m.capabilities), [false, false, false, false]);
  });
  test('sürücü açık ama veritabanı bayrağı kapalı/bilinmiyor → kapalı', async () => {
    const s = await selectPaymentProvider(TEST_ENV);
    for (const flag of [false, null, undefined, 'true', 1, {}]) assert.equal(onlinePaymentsOpen(s, flag), false, String(flag));
    assert.equal(onlinePaymentsOpen(s, true), true);
  });
  test('çevrimiçi ödeme hiçbir yerde varsayılan açık değil: bayrak varsayılanı false, .env.example sağlayıcı seçmez', () => {
    assert.match(read('supabase/pending/20270531000001_payment_provider.sql'), /add column if not exists accept_online_payments boolean not null default false;/);
    const example = read('.env.example');
    assert.doesNotMatch(example, /^PAYMENT_PROVIDER=(?!none\s*$)\S/m);
    assert.doesNotMatch(example, /^PAYMENT_FAKE_(E2E|SECRET)=\S/m);
  });
});

describe('PU-04 imza doğrulama', () => {
  const body = JSON.stringify(event());
  test('doğru imza (hex, büyük harf ve sha256= öneki)', () => {
    assert.deepEqual(verifyHmacSha256({ rawBody: body, signature: sign(body), secret: SECRET }), { ok: true });
    assert.deepEqual(verifyHmacSha256({ rawBody: body, signature: sign(body).toUpperCase(), secret: SECRET }), { ok: true });
    assert.deepEqual(verifyHmacSha256({ rawBody: body, signature: `sha256=${sign(body)}`, secret: SECRET }), { ok: true });
    const b64 = createHmac('sha256', SECRET).update(body).digest('base64');
    assert.deepEqual(verifyHmacSha256({ rawBody: body, signature: b64, secret: SECRET, encoding: 'base64' }), { ok: true });
  });
  test('yanlış imza: başka sır, değişmiş gövde (tek bayt / boşluk), tek hane farkı', () => {
    assert.deepEqual(verifyHmacSha256({ rawBody: body, signature: sign(body, `${SECRET}x`), secret: SECRET }), { ok: false, reason: 'bad_signature' });
    assert.deepEqual(verifyHmacSha256({ rawBody: `${body} `, signature: sign(body), secret: SECRET }), { ok: false, reason: 'bad_signature' });
    assert.deepEqual(verifyHmacSha256({ rawBody: body.replace('100', '101'), signature: sign(body), secret: SECRET }), { ok: false, reason: 'bad_signature' });
    const s = sign(body);
    const flipped = s.slice(0, -1) + (s.at(-1) === '0' ? '1' : '0');
    assert.deepEqual(verifyHmacSha256({ rawBody: body, signature: flipped, secret: SECRET }), { ok: false, reason: 'bad_signature' });
  });
  test('eksik başlık ve bozuk biçim', () => {
    for (const sig of [null, undefined, '', '   ']) assert.deepEqual(verifyHmacSha256({ rawBody: body, signature: sig, secret: SECRET }), { ok: false, reason: 'missing_signature' }, String(sig));
    for (const sig of ['abc', sign(body).slice(0, 63), `${sign(body)}00`, 'z'.repeat(64), sign(body).replace(/./, 'g')]) {
      assert.deepEqual(verifyHmacSha256({ rawBody: body, signature: sig, secret: SECRET }), { ok: false, reason: 'malformed_signature' }, sig);
    }
  });
  test('boyut sınırı: 64 KB tam sınırda kabul, bir bayt fazlası red (çok baytlı karakter bayt olarak sayılır)', () => {
    const exact = 'a'.repeat(MAX_WEBHOOK_BYTES);
    assert.deepEqual(verifyHmacSha256({ rawBody: exact, signature: sign(exact), secret: SECRET }), { ok: true });
    const over = `${exact}a`;
    assert.deepEqual(verifyHmacSha256({ rawBody: over, signature: sign(over), secret: SECRET }), { ok: false, reason: 'body_too_large' });
    const multi = 'ş'.repeat(MAX_WEBHOOK_BYTES / 2 + 1);
    assert.deepEqual(verifyHmacSha256({ rawBody: multi, signature: sign(multi), secret: SECRET }), { ok: false, reason: 'body_too_large' });
  });
  test('sır eksik ya da kısa → her durumda başarısız (boş sırla imzalanmış gövde dahil)', () => {
    for (const secret of [undefined, null, '', 'kisa']) {
      assert.deepEqual(verifyHmacSha256({ rawBody: body, signature: sign(body, secret || 'x'), secret }), { ok: false, reason: 'missing_secret' });
    }
  });
  test('karşılaştırma timingSafeEqual ile; === ya da startsWith ile imza karşılaştırılmaz', () => {
    const src = read('src/modules/billing/webhook-signature.ts');
    assert.match(src, /timingSafeEqual\(given, expected\)/);
    assert.doesNotMatch(src, /(given|expected|sig)\s*===\s*(given|expected|sig)/);
  });
  test('readBodyWithLimit: beyan edilen ve akan boyut sınırı', async () => {
    const big = new Request('https://x.test/', { method: 'POST', body: 'a'.repeat(MAX_WEBHOOK_BYTES + 1) });
    assert.deepEqual(await readBodyWithLimit(big), { ok: false, reason: 'too_large' });
    const lying = new Request('https://x.test/', { method: 'POST', body: 'a'.repeat(MAX_WEBHOOK_BYTES + 10), headers: { 'content-length': '5' } });
    assert.deepEqual(await readBodyWithLimit(lying), { ok: false, reason: 'too_large' });
    const ok = new Request('https://x.test/', { method: 'POST', body: 'merhaba' });
    assert.deepEqual(await readBodyWithLimit(ok), { ok: true, text: 'merhaba' });
    const bad = new Request('https://x.test/', { method: 'POST', body: new Uint8Array([0xff, 0xfe]) });
    assert.deepEqual(await readBodyWithLimit(bad), { ok: false, reason: 'unreadable' });
  });
});

function deps({ online = true, env = TEST_ENV, apply } = {}) {
  const calls = { apply: [], log: [], online: 0 };
  return {
    calls,
    deps: {
      selectProvider: () => selectPaymentProvider(env),
      onlineEnabled: async () => { calls.online += 1; if (online instanceof Error) throw online; return online; },
      apply: async (ev, sha) => { calls.apply.push([ev, sha]); return apply ? apply(ev, calls.apply.length) : { ok: true, result: 'applied' }; },
      log: (e) => calls.log.push(e),
    },
  };
}
const post = (body, headers = {}) => new Request('https://x.test/api/odeme/bildirim/fake', { method: 'POST', body, headers });

describe('PU-06 webhook işleyicisi', () => {
  const body = JSON.stringify(event());
  test('ödeme kapalıyken 404: sağlayıcı yok, ad eşleşmiyor, manual, bayrak kapalı ya da okunamıyor — gövde okunmaz', async () => {
    const variants = [
      ['sağlayıcı seçilmemiş', 'fake', deps({ env: {} })],
      ['manual adıyla çağrı', 'manual', deps({ env: { PAYMENT_PROVIDER: 'manual' } })],
      ['ad eşleşmiyor', 'iyzico', deps()],
      ['geçersiz ad', '../x', deps()],
      ['bayrak kapalı', 'fake', deps({ online: false })],
      ['bayrak okunamadı', 'fake', deps({ online: new Error('db') })],
      ['sır yok', 'fake', deps({ env: { NODE_ENV: 'test', PAYMENT_PROVIDER: 'fake' } })],
    ];
    for (const [name, param, d] of variants) {
      const req = post(body, { [FAKE_SIGNATURE_HEADER]: sign(body) });
      const res = await handlePaymentWebhook(req, param, d.deps);
      assert.equal(res.status, 404, name);
      assert.equal(req.bodyUsed, false, `${name}: gövde okundu`);
      assert.equal(d.calls.apply.length, 0, `${name}: uygulama çağrıldı`);
    }
  });
  test('yanlış / eksik imza → 401, veritabanına gidilmez', async () => {
    for (const headers of [{}, { [FAKE_SIGNATURE_HEADER]: sign(body, `${SECRET}x`) }, { [FAKE_SIGNATURE_HEADER]: 'bozuk' }]) {
      const d = deps();
      const res = await handlePaymentWebhook(post(body, headers), 'fake', d.deps);
      assert.equal(res.status, 401);
      assert.deepEqual(await res.json(), { error: 'invalid_signature' });
      assert.equal(d.calls.apply.length, 0);
    }
  });
  test('büyük gövde → 413, uygulama yok', async () => {
    const d = deps();
    const big = 'a'.repeat(MAX_WEBHOOK_BYTES + 1);
    const res = await handlePaymentWebhook(post(big, { [FAKE_SIGNATURE_HEADER]: sign(big) }), 'fake', d.deps);
    assert.equal(res.status, 413);
    assert.equal(d.calls.apply.length, 0);
  });
  test('geçerli olay → 200; ham gövde özeti ve normalleştirilmiş olay uygulamaya gider', async () => {
    const d = deps();
    const res = await handlePaymentWebhook(post(body, { [FAKE_SIGNATURE_HEADER]: sign(body) }), 'fake', d.deps);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, results: ['applied'] });
    const [[ev, sha]] = d.calls.apply;
    assert.equal(sha, sha256Hex(body));
    assert.equal(ev.provider, 'fake');
    assert.equal(ev.providerSubscriptionRef, 'fsub_1');
    assert.equal(res.headers.get('cache-control'), 'no-store');
  });
  test('tekrar gelen olay → 200 duplicate; geçici hata → 503; kalıcı ret → 200 rejected', async () => {
    const dup = deps({ apply: () => ({ ok: true, result: 'duplicate' }) });
    const r1 = await handlePaymentWebhook(post(body, { [FAKE_SIGNATURE_HEADER]: sign(body) }), 'fake', dup.deps);
    assert.equal(r1.status, 200);
    assert.deepEqual(await r1.json(), { ok: true, results: ['duplicate'] });
    const tmp = deps({ apply: () => ({ ok: false, retryable: true }) });
    assert.equal((await handlePaymentWebhook(post(body, { [FAKE_SIGNATURE_HEADER]: sign(body) }), 'fake', tmp.deps)).status, 503);
    const perm = deps({ apply: () => ({ ok: false, retryable: false }) });
    const r3 = await handlePaymentWebhook(post(body, { [FAKE_SIGNATURE_HEADER]: sign(body) }), 'fake', perm.deps);
    assert.equal(r3.status, 200);
    assert.deepEqual(await r3.json(), { ok: true, results: ['rejected'] });
  });
  test('imzalı ama bozuk / eksik alanlı gövde → 400, uygulama yok', async () => {
    for (const raw of ['not json', '[]', JSON.stringify(event({ kind: 'chargeback' })), JSON.stringify(event({ period_end: null }))]) {
      const d = deps();
      const res = await handlePaymentWebhook(post(raw, { [FAKE_SIGNATURE_HEADER]: sign(raw) }), 'fake', d.deps);
      assert.equal(res.status, 400, raw);
      assert.equal(d.calls.apply.length, 0);
    }
  });
});

describe('PU-05 sır sızmaz', () => {
  test('yanıt gövdesi, günlük ve sonuç nesnelerinde sır, imza ve ham gövde yok', async () => {
    const marker = 'GIZLI-KISISEL-VERI-12345';
    const body = JSON.stringify(event({ id: 'evt_redact', note: marker }));
    const goodSig = sign(body);
    const seen = [];
    const original = { log: console.log, info: console.info, warn: console.warn, error: console.error };
    for (const k of Object.keys(original)) console[k] = (...a) => seen.push(a.map(String).join(' '));
    try {
      for (const sig of [goodSig, sign(body, `${SECRET}x`)]) {
        const d = deps();
        const res = await handlePaymentWebhook(post(body, { [FAKE_SIGNATURE_HEADER]: sig }), 'fake', d.deps);
        const text = await res.text();
        const all = [text, JSON.stringify(d.calls.log), ...seen].join('\n');
        for (const s of [SECRET, goodSig, marker, 'evt_redact']) assert.ok(!all.includes(s), `sızıntı: ${s.slice(0, 6)}…`);
        assert.ok(d.calls.log.length >= 1, 'en az bir günlük satırı');
        for (const e of d.calls.log) assert.deepEqual(Object.keys(e).sort().filter((k) => !['provider', 'eventIdSha256', 'result'].includes(k)), []);
      }
      const r = verifyHmacSha256({ rawBody: body, signature: sign(body, 'baska'), secret: SECRET });
      assert.ok(!JSON.stringify(r).includes(SECRET));
      const s = await selectPaymentProvider(TEST_ENV);
      assert.ok(!JSON.stringify({ ...s, provider: s.provider.id, cfg: s.provider.isConfigured() }).includes(SECRET));
    } finally {
      Object.assign(console, original);
    }
  });
  test('ödeme anahtarı NEXT_PUBLIC_ önekiyle tanımlanmaz; ödeme modülleri istemci bileşenine girmez', () => {
    const files = [];
    const walk = (d) => { for (const f of readdirSync(path.join(root, d))) { const p = `${d}/${f}`; if (statSync(path.join(root, p)).isDirectory()) walk(p); else if (/\.(ts|tsx|mjs|js)$/.test(f)) files.push(p); } };
    walk('src');
    for (const f of files) {
      const src = read(f);
      assert.doesNotMatch(src, /NEXT_PUBLIC_[A-Z_]*(PAYMENT|IYZICO|PAYMENT_FAKE)/, f);
      if (/^['"]use client['"]/m.test(src)) assert.doesNotMatch(src, /@\/modules\/billing\/(provider|webhook|state)/, `${f}: istemci bileşeni ödeme çekirdeğini içe aktarıyor`);
    }
    assert.match(read('src/modules/billing/webhook-server.ts'), /^import 'server-only';/);
  });
});

describe('PU-07 sahte gövde doğrulaması', () => {
  test('geçerli olay normalleşir; kurum kimliği gövdeden alınmaz', () => {
    const n = normalizeFakeEvent(event({ organization_id: '00000000-0000-0000-0000-000000000001' }));
    assert.equal(n.provider, 'fake');
    assert.equal(n.kind, 'payment_succeeded');
    assert.ok(!('organization_id' in n) && !('orgId' in n));
  });
  test('eksik / bozuk alanlar reddedilir', () => {
    for (const bad of [
      null, [], 'x', event({ id: '' }), event({ id: 'a b' }), event({ id: 'x'.repeat(201) }), event({ kind: 'paid' }), event({ subscription_ref: undefined }),
      event({ occurred_at: 'dün' }), event({ occurred_at: undefined }), event({ period_end: undefined }), event({ amount: -1 }), event({ amount: '100' }),
      event({ amount: Number.POSITIVE_INFINITY }), event({ currency: 'GBP' }), event({ period_end: 12 }),
    ]) assert.equal(normalizeFakeEvent(bad), null, JSON.stringify(bad));
    assert.ok(normalizeFakeEvent(event({ kind: 'refund', period_end: null, amount: null, currency: null })));
  });
  test('webhook rotası: yalnız POST işler; GET 404; Node çalışma ortamı', () => {
    const src = read('src/app/api/odeme/bildirim/[provider]/route.ts');
    assert.match(src, /export const runtime = 'nodejs';/);
    assert.match(src, /export function GET\(\) \{\n {2}return notFound\(\);/);
    assert.match(src, /handlePaymentWebhook\(request, provider, createWebhookDeps\(\)\)/);
  });
});

describe('PU-08 inceleme düzeltmeleri (P6_CEKIRDEK_INCELEME: O-1, D-1, D-2, D-4)', () => {
  const body = JSON.stringify(event());
  test('O-1: eşleşmeyen sağlayıcı referansı → 503 (sağlayıcı yeniden dener); sonuç kaybolmaz', async () => {
    const d = deps({ apply: () => ({ ok: true, result: 'unknown_subscription' }) });
    const res = await handlePaymentWebhook(post(body, { [FAKE_SIGNATURE_HEADER]: sign(body) }), 'fake', d.deps);
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: 'unmatched_subscription' });
    assert.equal(d.calls.log.at(-1).result, 'unknown_subscription');
  });
  test('D-1: rota GET dışındaki her metotta da 404 (405 değil)', async () => {
    const route = await import('@/app/api/odeme/bildirim/[provider]/route');
    for (const m of ['GET', 'HEAD', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
      assert.equal(typeof route[m], 'function', `${m} tanımlı değil`);
      assert.equal((await route[m]()).status, 404, m);
    }
  });
  test('D-2: sahte sürücü izni izin listesiyle (NODE_ENV=test ya da development + açık E2E bayrağı; VERCEL_ENV yok/development)', () => {
    assert.equal(isFakeAllowed({ PAYMENT_FAKE_E2E: '1' }), false, 'NODE_ENV tanımsız + E2E');
    assert.equal(isFakeAllowed({ NODE_ENV: 'staging', PAYMENT_FAKE_E2E: '1' }), false, 'bilinmeyen NODE_ENV');
    assert.equal(isFakeAllowed({ NODE_ENV: 'test', VERCEL_ENV: 'preview' }), false, 'Vercel preview');
    assert.equal(isFakeAllowed({ NODE_ENV: 'development', VERCEL_ENV: 'preview', PAYMENT_FAKE_E2E: '1' }), false);
    assert.equal(isFakeAllowed({ NODE_ENV: 'test', PAYMENT_FAKE_E2E: '1', VERCEL_ENV: 'production' }), false);
    assert.equal(isFakeAllowed({ NODE_ENV: 'development', PAYMENT_FAKE_E2E: 'true' }), false, 'bayrak yalnız "1"');
    assert.equal(isFakeAllowed({ NODE_ENV: 'test' }), true);
    assert.equal(isFakeAllowed({ NODE_ENV: 'test', VERCEL_ENV: 'development' }), true);
    assert.equal(isFakeAllowed({ NODE_ENV: 'development', PAYMENT_FAKE_E2E: '1' }), true);
  });
  test('D-4: tutar üst sınırı (numeric(12,2)) ve en çok 2 ondalık; taşma kalıcı ret sayılır', async () => {
    assert.equal(normalizeFakeEvent(event({ amount: 1e13 })), null);
    assert.equal(normalizeFakeEvent(event({ amount: 10_000_000_000 })), null);
    assert.equal(normalizeFakeEvent(event({ amount: 0.001 })), null);
    assert.ok(normalizeFakeEvent(event({ amount: 9_999_999_999.99 })));
    assert.ok(normalizeFakeEvent(event({ amount: 12.5 })));
    const { isPermanentApplyError } = await import('@/modules/billing/webhook');
    assert.equal(isPermanentApplyError({ code: '22003', message: 'numeric field overflow' }), true);
    assert.equal(isPermanentApplyError({ code: '22023', message: 'invalid_amount' }), true);
    assert.equal(isPermanentApplyError({ code: 'P0001', message: 'org_mismatch' }), true);
    assert.equal(isPermanentApplyError({ code: '40001', message: 'could not serialize access' }), false);
    assert.equal(isPermanentApplyError({ code: '57014', message: 'canceling statement due to statement timeout' }), false);
    assert.equal(isPermanentApplyError({ message: 'fetch failed' }), false);
  });
});
