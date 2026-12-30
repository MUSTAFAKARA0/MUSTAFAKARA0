/**
 * G-SEC-09b: Supabase oturum çerezi (`sb-…-auth-token`) HttpOnly yazılır.
 *
 *  - Davranış: `@supabase/ssr` istemcisi `SESSION_COOKIE_OPTIONS` ile kurulup sahte bir Auth yanıtıyla
 *    giriş yapıldığında (ağ yok) yazılan her oturum çerezi httpOnly, sameSite=lax, path=/ taşır.
 *    Aynı istemci seçeneksiz kurulduğunda kütüphane varsayılanının httpOnly:false olduğu da sabitlenir:
 *    kütüphane sürümü varsayılanı değiştirirse ya da düzeltme geri alınırsa test bunu gösterir.
 *  - Süre: oturum çerezi son yenilemeden 30 gün sonra biter (kütüphane kendi 400 gününü yazar, seçenekle değişmez); silme çerezi değişmez.
 *  - Bağlantı: iki `createServerClient` çağrısı (sunucu istemcisi ve proxy yenilemesi) bu sabiti verir.
 *  - Tarayıcı: istemci bileşenlerinde Supabase oturumunu okuyan kod yoktur (HttpOnly bunu bozardı).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServerClient } from '@supabase/ssr';
import { PAGE_DEFINITIONS } from '../../src/modules/content/default-pages.ts';
import { SESSION_COOKIE_OPTIONS, SESSION_MAX_AGE_SECONDS, sessionCookieOptions, sessionCookieWrite } from '../../src/lib/supabase/cookie-options.ts';

const SRC = new URL('../../src/', import.meta.url).pathname;
const read = (rel) => readFileSync(join(SRC, rel), 'utf8');

function b64url(obj) {
  return Buffer.from(JSON.stringify(obj)).toString('base64url');
}

/** Supabase Auth'un parola ile giriş yanıtını taklit eden fetch; gerçek ağa çıkılmaz. */
function fakeAuthFetch() {
  const now = Math.floor(Date.now() / 1000);
  const user = {
    id: '00000000-0000-4000-8000-000000000001',
    aud: 'authenticated',
    role: 'authenticated',
    email: 'kisi@example.test',
    app_metadata: {},
    user_metadata: {},
    created_at: new Date().toISOString(),
  };
  const accessToken = `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: user.id, aud: 'authenticated', role: 'authenticated', exp: now + 3600, iat: now })}.imza`;
  return async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    assert.match(url, /\/auth\/v1\/token\?grant_type=password$/);
    const body = {
      access_token: accessToken,
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: now + 3600,
      refresh_token: 'yenileme-jetonu',
      user,
    };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
}

async function signInAndCollectCookies(cookieOptions) {
  const written = [];
  const supabase = createServerClient('http://supabase.example.test', 'anon-anahtar', {
    ...(cookieOptions ? { cookieOptions } : {}),
    global: { fetch: fakeAuthFetch() },
    cookies: {
      getAll: () => [],
      setAll: (cookies) => written.push(...cookies),
    },
  });
  const { error } = await supabase.auth.signInWithPassword({
    email: 'kisi@example.test',
    password: 'test-parolasi',
  });
  assert.equal(error, null);
  // @supabase/ssr çerezleri oturum olayından sonra yazar; kuyruğun boşalmasını bekle
  for (let i = 0; i < 20 && written.length === 0; i += 1) await new Promise((r) => setImmediate(r));
  const session = written.filter((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name) && c.value);
  assert.ok(session.length > 0, `oturum çerezi yazılmadı: ${written.map((c) => c.name).join(', ')}`);
  return session;
}

describe('Supabase oturum çerezi (G-SEC-09b)', () => {
  test('sabit: httpOnly true, sameSite lax, path /', () => {
    assert.deepEqual({ ...SESSION_COOKIE_OPTIONS }, { httpOnly: true, sameSite: 'lax', path: '/', secure: process.env.NODE_ENV === 'production' });
  });

  test('L-2 secure: üretim derlemesinde açık, geliştirme ve testte kapalı', () => {
    assert.deepEqual(sessionCookieOptions({ NODE_ENV: 'production' }), { httpOnly: true, sameSite: 'lax', path: '/', secure: true });
    for (const NODE_ENV of ['development', 'test', undefined]) assert.equal(sessionCookieOptions({ NODE_ENV }).secure, false, String(NODE_ENV));
  });

  test('girişte yazılan her sb-…-auth-token çerezi HttpOnly', async () => {
    const cookies = await signInAndCollectCookies(SESSION_COOKIE_OPTIONS);
    for (const c of cookies) {
      assert.equal(c.options.secure, SESSION_COOKIE_OPTIONS.secure, c.name);
      assert.equal(c.options.httpOnly, true, c.name);
      assert.equal(c.options.sameSite, 'lax', c.name);
      assert.equal(c.options.path, '/', c.name);
      assert.ok(Number(c.options.maxAge) > 0, `${c.name}: kalıcı oturum süresi korunur`);
    }
  });

  test('L-2 üretim seçenekleriyle girişte yazılan çerez Secure + HttpOnly', async () => {
    const cookies = await signInAndCollectCookies(sessionCookieOptions({ NODE_ENV: 'production' }));
    for (const c of cookies) assert.deepEqual([c.options.secure, c.options.httpOnly], [true, true], c.name);
  });

  test('kütüphane varsayılanı httpOnly:false (seçenek verilmezse çerez betikten okunur)', async () => {
    const cookies = await signInAndCollectCookies(null);
    assert.ok(cookies.every((c) => c.options.httpOnly === false));
  });

  test('süre: yazılan oturum çerezi 30 gün; silinen çerez silinmiş kalır', async () => {
    assert.equal(SESSION_MAX_AGE_SECONDS, 30 * 24 * 60 * 60);
    for (const c of await signInAndCollectCookies(SESSION_COOKIE_OPTIONS)) {
      const written = sessionCookieWrite(c.options);
      assert.deepEqual(written, { ...c.options, maxAge: SESSION_MAX_AGE_SECONDS }, c.name);
    }
    assert.equal(sessionCookieWrite({ ...SESSION_COOKIE_OPTIONS, maxAge: 0 }).maxAge, 0);
    assert.match(PAGE_DEFINITIONS.cookies.template, /\| sb-…-auth-token \|[^\n]*\| Oturum kapatılana kadar; panel 30 gün kullanılmazsa kendiliğinden biter \|/);
  });

  for (const file of ['lib/supabase/server.ts', 'proxy.ts']) {
    test(`${file}: createServerClient çağrısı SESSION_COOKIE_OPTIONS verir`, () => {
      const src = read(file);
      const calls = src.split('createServerClient').length - 2; // içe aktarma satırı hariç çağrı sayısı
      assert.equal(calls, 1, `${file} içinde beklenmeyen createServerClient sayısı`);
      assert.match(src, /createServerClient(<[^>]+>)?\([^)]*?\{\s*cookieOptions: SESSION_COOKIE_OPTIONS,/s);
      assert.match(src, /setAll\(cookiesToSet\) \{[\s\S]*?\.set\(name, value, sessionCookieWrite\(options\)\)/);
      assert.doesNotMatch(src, /\.set\(name, value, options\)/);
    });
  }

  test('tarayıcı kodunda Supabase oturumunu okuyan çağrı yok', () => {
    const files = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(name)) files.push(full);
      }
    };
    walk(SRC);
    const forbidden = /createBrowserClient|onAuthStateChange|document\.cookie/;
    const offenders = files.filter((f) => forbidden.test(readFileSync(f, 'utf8')));
    assert.deepEqual(offenders, []);
    const clientFiles = files.filter((f) => /^\s*['"]use client['"]/.test(readFileSync(f, 'utf8')));
    const sessionReaders = clientFiles.filter((f) => /@supabase\/(ssr|supabase-js)|auth\.get(Session|User)\(/.test(readFileSync(f, 'utf8')));
    assert.deepEqual(sessionReaders, []);
  });
});
