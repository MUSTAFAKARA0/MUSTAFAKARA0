/**
 * IS: sunucu imza anahtarı (APP_SIGNING_SECRET). Üç imza (platform oturum alanı, site önizleme belirteci, alan adı
 * doğrulama kodu) Supabase anahtarından ayrı bir sırra taşınabilir.
 *
 *  IS-01  Sır tanımsız / boş: imzalar bugünküyle BİREBİR aynı (SUPABASE_SERVICE_ROLE_KEY, o yoksa IP_HASH_SALT)
 *  IS-02  Sır tanımlı: üç imza da yalnız yeni sırla; Supabase anahtarı değişince imzalar değişmez
 *  IS-03  Kısa sır: imza üretilmez, eski anahtara da düşülmez; bir kez, değeri yazmadan loglanır
 *  IS-04  Amaç ayrımı: bir amaç için üretilen imza ötekinde geçmez
 *  IS-05  Geçiş: eski platform oturumu ofis alanına düşer, eski önizleme belirteci geçersizdir
 *  IS-06  Geçiş: bekleyen alan adının kodu panelde AYNI kalır (özet eşleşmesi); sır tanımsızken ek sorgu yok
 *  IS-07  Yapılandırma: derleme kısa sırrı durdurur; ön kontrol ve .env.example değişkeni tanır
 *
 * Çalıştırma: npm run test:unit
 */
import { afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { fileURLToPath } from 'node:url';

// session.ts ve service.ts Next çalışma zamanı ister; burada yalnız imza yolları kullanılır
const STUB = `data:text/javascript,${encodeURIComponent('const no = () => { throw new Error("stub"); }; export const notFound = no, redirect = no, headers = no, cookies = no, updateTag = no, unstable_cache = (f) => f, cacheTag = no, cacheLife = no, revalidateTag = no, revalidatePath = no, after = no;')}`;
register(`data:text/javascript,${encodeURIComponent(`export const resolve = (s, c, n) => (/^next\\/(headers|navigation|cache|server)$/.test(s) ? { url: ${JSON.stringify(STUB)}, shortCircuit: true } : n(s, c));`)}`);
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:9';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'birim-test';

const { serverEnv } = await import('@/lib/server-env');
const { __resetSigningWarningForTests } = await import('@/lib/signing-key');
const { sessionScopeValue } = await import('@/platform/auth/session');
const { createPreviewToken, verifyPreviewToken } = await import('@/site-config/preview');
const { hashVerificationValue, newVerification, verificationValue } = await import('@/modules/domains/verification');
const { listDomains } = await import('@/modules/domains/service');

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (p) => readFileSync(root + p, 'utf8');
const hmac = (key, message) => createHmac('sha256', key).update(message).digest('base64url');

const SERVICE = 'birim-test-servis-anahtari';
const SALT = 'birim-test-tuzu';
const SECRET = 'birim-test-imza-sirri-'.padEnd(32, 'x');
const ORG = '11111111-1111-4111-8111-111111111111';
const DOMAIN = { id: '33333333-3333-4333-8333-333333333333', orgId: ORG, hostname: 'a.example.com', nonce: 'a'.repeat(32) };
const NOW = Date.UTC(2026, 11, 23);
const EXP = NOW / 1000 + 3600;

const original = { ...serverEnv };
const originalFetch = globalThis.fetch;
const originalError = console.error;
let logs = [];
const setKeys = (secret, service = SERVICE, salt = SALT) => Object.assign(serverEnv, { appSigningSecret: secret, supabaseServiceRoleKey: service, ipHashSalt: salt });

beforeEach(() => {
  logs = [];
  console.error = (...a) => logs.push(a.join(' '));
  __resetSigningWarningForTests();
});
afterEach(() => {
  Object.assign(serverEnv, original);
  globalThis.fetch = originalFetch;
  console.error = originalError;
});

const expected = (key) => ({
  scope: `platform.${hmac(key, 'eg-scope|platform|kullanici|oturum')}`,
  preview: `${ORG}.${EXP}.${hmac(key, `eg-site-preview|${ORG}.${EXP}`)}`,
  domain: `karay-site-verification=${hmac(key, `eg-domain-verify|${DOMAIN.id}|${ORG}|a.example.com|${DOMAIN.nonce}`)}`,
});
const actual = () => ({ scope: sessionScopeValue('platform', 'kullanici', 'oturum'), preview: createPreviewToken(ORG, NOW), domain: verificationValue(DOMAIN) });

describe('IS: imza anahtarı', () => {
  test('IS-01 · sır tanımsız ya da boş: imzalar bugünküyle birebir aynı', () => {
    setKeys('');
    assert.deepEqual(actual(), expected(SERVICE));
    setKeys('', '');
    assert.deepEqual(actual(), expected(SALT));
    setKeys('', '', '');
    assert.deepEqual(actual(), { scope: null, preview: null, domain: null });
    assert.deepEqual(logs, []);
    // Ortamda yalnız boşluk = tanımsız (server-env kırpar)
    assert.match(read('src/lib/server-env.ts'), /appSigningSecret: \(process\.env\.APP_SIGNING_SECRET \?\? ''\)\.trim\(\)/);
  });

  test('IS-02 · sır tanımlı: üç imza yalnız yeni sırla; Supabase anahtarı değişince aynı kalır', () => {
    setKeys(SECRET);
    assert.deepEqual(actual(), expected(SECRET));
    setKeys(SECRET, 'baska-servis-anahtari', 'baska-tuz');
    assert.deepEqual(actual(), expected(SECRET));
    assert.deepEqual(logs, []);
  });

  test('IS-03 · kısa sır: imza yok, eski anahtara düşülmez, değer loga yazılmadan bir kez loglanır', () => {
    for (const short of ['kisa-deger', 'k'.repeat(31)]) {
      __resetSigningWarningForTests();
      logs = [];
      setKeys(short);
      assert.deepEqual(actual(), { scope: null, preview: null, domain: null });
      assert.equal(newVerification(DOMAIN), null);
      assert.equal(verifyPreviewToken(expected(SERVICE).preview, NOW), null);
      assert.equal(verifyPreviewToken(expected(short).preview, NOW), null);
      assert.equal(logs.length, 1);
      assert.match(logs[0], /APP_SIGNING_SECRET/);
      assert.ok(!logs[0].includes(short));
    }
    setKeys('k'.repeat(32));
    assert.ok(createPreviewToken(ORG, NOW));
  });

  test('IS-04 · amaç ayrımı: aynı sırla üç amacın imzaları farklı ve birbirinin yerine geçmez', () => {
    setKeys(SECRET);
    const payload = `${ORG}.${EXP}`;
    for (const prefix of ['eg-scope', 'eg-domain-verify', '']) assert.equal(verifyPreviewToken(`${payload}.${hmac(SECRET, `${prefix}|${payload}`)}`, NOW), null, prefix);
    assert.equal(verifyPreviewToken(`${payload}.${hmac(SECRET, `eg-site-preview|${payload}`)}`, NOW), ORG);
    assert.notEqual(sessionScopeValue('platform', 'k', 'o').slice(9), sessionScopeValue('office', 'k', 'o').slice(7));
  });

  test('IS-10 · bozuk önizleme bağlantısı hata vermez, geçersiz sayılır; sağlam bağlantı çalışır', () => {
    setKeys(SECRET);
    const good = createPreviewToken(ORG, NOW);
    const [org, exp, sig] = good.split('.');
    const broken = [`${sig.slice(0, -1)}ş`, `${sig.slice(0, -1)}😀`, 'ü'.repeat(sig.length), sig.slice(0, -1), `${sig}a`, ''];
    for (const s of broken) assert.equal(verifyPreviewToken(`${org}.${exp}.${s}`, NOW), null, s);
    for (const t of ['', '.', '..', '...', 'ş.ş.ş', `${good}.x`]) assert.equal(verifyPreviewToken(t, NOW), null, t);
    assert.equal(verifyPreviewToken(good, NOW), ORG);
  });

  test('IS-05 · geçiş: eski platform oturumu ve eski önizleme belirteci geçersizleşir', () => {
    setKeys('');
    const before = actual();
    setKeys(SECRET);
    assert.equal(verifyPreviewToken(before.preview, NOW), null);
    // getSessionScope çerezi beklenen değerle karşılaştırır; tutmayan değer ofis alanıdır (yeniden giriş gerekir)
    assert.notEqual(sessionScopeValue('platform', 'kullanici', 'oturum'), before.scope);
    assert.match(read('src/platform/auth/session.ts'), /timingSafeEqual\(Buffer\.from\(expected\), Buffer\.from\(value\)\) \? 'platform' : 'office'/);
  });
});

describe('IS-06 · bekleyen alan adı kodları', () => {
  /** PostgREST yerine: domain_list bir bekleyen satır döner; organization_domains sorgusu saklanan özetle süzülür */
  function database(storedHash) {
    const calls = [];
    globalThis.fetch = async (input) => {
      const url = new URL(typeof input === 'string' ? input : input.url ?? input.href);
      calls.push(url);
      const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
      if (url.pathname.endsWith('/rpc/domain_list'))
        return json([{ id: DOMAIN.id, hostname: DOMAIN.hostname, status: 'pending', is_primary: false, verified_at: null, activated_at: null, verification_expires_at: new Date(Date.now() + 86_400_000).toISOString(), verification_nonce: DOMAIN.nonce }]);
      assert.equal(url.pathname, '/rest/v1/organization_domains');
      assert.equal(url.searchParams.get('organization_id'), `eq.${ORG}`);
      assert.equal(url.searchParams.get('select'), 'id', 'özet uygulamaya okunmaz');
      return json(url.searchParams.get('verification_token_hash').includes(storedHash) ? [{ id: DOMAIN.id }] : []);
    };
    return calls;
  }
  const shown = async () => (await listDomains({ userId: 'u', platform: false }, ORG))[0].verification.value;

  test('sır tanımsız: bugünkü kod, ek sorgu yok', async () => {
    setKeys('');
    const calls = database('kullanilmaz');
    assert.equal(await shown(), expected(SERVICE).domain);
    assert.equal(calls.length, 1);
  });

  test('sır sonradan tanımlandı: eski anahtarla üretilmiş kod panelde aynı kalır ve özeti tutar', async () => {
    const old = expected(SERVICE).domain;
    setKeys(SECRET);
    database(hashVerificationValue(old));
    assert.equal(await shown(), old);
  });

  test('yeni sırla üretilmiş kod yeni sırla gösterilir', async () => {
    setKeys(SECRET);
    database(hashVerificationValue(expected(SECRET).domain));
    assert.equal(await shown(), expected(SECRET).domain);
  });

  test('yeni üretilen kod (ekle / yeni kod) her zaman yeni sırla', () => {
    setKeys(SECRET);
    const v = newVerification(DOMAIN);
    assert.equal(v.value, `karay-site-verification=${hmac(SECRET, `eg-domain-verify|${DOMAIN.id}|${ORG}|a.example.com|${v.nonce}`)}`);
  });
});

describe('IS-07 · yapılandırma', () => {
  const run = (args, env) => spawnSync(process.execPath, args, { cwd: root, env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
  const BUILD = {
    VERCEL: '1', NEXT_PUBLIC_SUPABASE_URL: 'https://ornek.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'a', SUPABASE_SERVICE_ROLE_KEY: 'b',
    NEXT_PUBLIC_SITE_URL: 'https://ornek.example', IP_HASH_SALT: 'c', CRON_SECRET: 'd',
  };
  const build = (extra) => run(['--import', './tests/unit/register-alias.mjs', '--input-type=module', '-e', "await import('./next.config.ts')"], { ...BUILD, ...extra });

  test('derleme: sır isteğe bağlı; kısa sır değeri yazılmadan durdurulur', () => {
    for (const ok of [{}, { APP_SIGNING_SECRET: ' ' }, { APP_SIGNING_SECRET: SECRET }]) assert.equal(build(ok).status, 0, build(ok).stderr);
    const bad = build({ APP_SIGNING_SECRET: 'kisa-deger' });
    assert.notEqual(bad.status, 0);
    assert.match(bad.stderr, /APP_SIGNING_SECRET en az 32 karakter/);
    assert.ok(!bad.stderr.includes('kisa-deger'));
  });

  test('derleme: yeni tür anahtarlar kabul edilir; yer değiştirmiş anahtar değeri yazılmadan durdurulur', () => {
    const P = 'sb_publishable_ornek', G = 'sb_secret_ornek';
    const ok = build({ NEXT_PUBLIC_SUPABASE_ANON_KEY: P, SUPABASE_SERVICE_ROLE_KEY: G });
    assert.equal(ok.status, 0, ok.stderr);
    for (const [env, name] of [[{ SUPABASE_SERVICE_ROLE_KEY: P }, 'SUPABASE_SERVICE_ROLE_KEY'], [{ NEXT_PUBLIC_SUPABASE_ANON_KEY: G }, 'NEXT_PUBLIC_SUPABASE_ANON_KEY']]) {
      const bad = build(env);
      assert.notEqual(bad.status, 0);
      assert.match(bad.stderr, new RegExp(`${name} alanına`));
      assert.ok(!bad.stderr.includes(P) && !bad.stderr.includes(G));
    }
  });

  test('ön kontrol: tanımsız = bilgi, kısa = hata, başka sırla aynı = uyarı, NEXT_PUBLIC_ = hata', () => {
    const pre = (env) => { const r = run(['scripts/prelaunch-check.mjs'], env); return r.stdout + r.stderr; };
    const line = (out) => out.split('\n').filter((l) => l.includes('APP_SIGNING_SECRET')).join('\n');
    assert.match(line(pre({})), /tanımlı değil/);
    assert.match(line(pre({ APP_SIGNING_SECRET: 'kisa-deger' })), /en az 32 karakter/);
    assert.match(line(pre({ APP_SIGNING_SECRET: SECRET, CRON_SECRET: SECRET })), /CRON_SECRET ile aynı/);
    assert.match(line(pre({ NEXT_PUBLIC_APP_SIGNING_SECRET: SECRET })), /tarayıcıya sızar/);
    assert.equal(line(pre({ APP_SIGNING_SECRET: SECRET })), '');
  });

  test('.env.example ve SETUP.md değişkeni tanır; değer boş', () => {
    assert.match(read('.env.example'), /^APP_SIGNING_SECRET=$/m);
    assert.match(read('SETUP.md'), /`APP_SIGNING_SECRET`/);
  });

  test('üç imza yeri anahtarı yalnız ortak yardımcıdan alır', () => {
    for (const f of ['src/platform/auth/session.ts', 'src/site-config/preview.ts', 'src/modules/domains/verification.ts']) {
      assert.match(read(f), /from '@\/lib\/signing-key'/, f);
      assert.doesNotMatch(read(f), /serverEnv/, f);
    }
  });
});
