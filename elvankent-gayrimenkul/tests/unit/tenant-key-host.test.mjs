/**
 * Kiracı anahtarı tek yerden hesaplanır: sunucu (getTenantKeyFromRequest) ile proxy aynı Host'tan aynı anahtarı üretir.
 * Gerçek proxy ve gerçek sunucu fonksiyonu çalışır; yalnız next/headers istek başlıklarını testten okur.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { NextRequest } from 'next/server.js';
import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match.js';

const HEADERS = `data:text/javascript,${encodeURIComponent('export const headers = async () => globalThis.__istekBasliklari; export const cookies = async () => ({ get: () => undefined, getAll: () => [] });')}`;
const NEXT = { 'next/headers': HEADERS, 'next/navigation': 'next/dist/client/components/navigation.react-server.js', 'next/cache': 'next/cache.js', 'next/server': 'next/server.js' };
register(`data:text/javascript,${encodeURIComponent(`const M = ${JSON.stringify(NEXT)}; export const resolve = (s, c, next) => next(M[s] ?? s, c);`)}`);

Object.assign(process.env, {
  DEFAULT_TENANT_SLUG: 'varsayilan-ofis',
  PLATFORM_ROOT_DOMAIN: 'Platform.example.test',
  NEXT_PUBLIC_SITE_URL: 'https://varsayilan.example.test',
  KARAY_HOSTS: 'karay.example.test',
  NEXT_PUBLIC_SUPABASE_URL: '',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: '',
});
const { proxy } = await import('../../src/proxy.ts');
const { getTenantKeyFromRequest } = await import('../../src/platform/tenant/tenant.ts');

const BEKLENEN = [
  ['ofis-a.example.test', 'ofis-a.example.test'],
  ['OFIS-A.example.test:443', 'ofis-a.example.test'],
  ['ofis1.platform.example.test', 'ofis1'],
  ['a.b.platform.example.test', '-'],
  ['platform.example.test', 'varsayilan-ofis'],
  ['varsayilan.example.test', 'varsayilan-ofis'],
  ['www.varsayilan.example.test', 'varsayilan-ofis'],
  ['proje-onizleme.vercel.app', 'varsayilan-ofis'],
  ['localhost:3000', 'varsayilan-ofis'],
  ['karay.example.test', 'karay.example.test'],
];

const sunucu = (basliklar) => {
  globalThis.__istekBasliklari = new Headers(basliklar);
  return getTenantKeyFromRequest();
};

test("kiracı anahtarı Host'tan hesaplanır: sunucu ve proxy aynı değeri verir", async () => {
  for (const [host, anahtar] of BEKLENEN) {
    assert.equal(await sunucu({ host }), anahtar, `sunucu ${host}`);
    // /api yolu yeniden yazılmaz: proxy'nin ilettiği değer doğrudan görülür
    const yanit = await proxy(new NextRequest(`https://${host}/api/health`, { headers: { host } }));
    assert.equal(yanit.headers.get('x-middleware-request-x-tenant-key'), anahtar, `proxy ${host}`);
  }
});

test("kiracı anahtarı Host'tan hesaplanır: diğer istek başlıkları sonucu değiştirmez", async () => {
  const diger = { 'x-tenant-key': 'ofis-b', 'x-forwarded-host': 'ofis-b.example.test', forwarded: 'host=ofis-b.example.test' };
  for (const [host, anahtar] of BEKLENEN) assert.equal(await sunucu({ host, ...diger }), anahtar, host);
});

test("kiracı anahtarı Host'tan hesaplanır: Host yoksa varsayılan ofis", async () => {
  assert.equal(await sunucu({ 'x-forwarded-host': 'ofis-b.example.test' }), 'varsayilan-ofis');
});

test('iç kiracı yolu dış adres değildir: yalnız /t ve altı ana sayfaya yönlenir', async () => {
  const kurallar = (await (await import('../../next.config.ts')).default.redirects()).filter((r) => r.source.startsWith('/t/'));
  assert.deepEqual(kurallar, [{ source: '/t/:path*', destination: '/', permanent: false }]);
  const eslesir = (yol) => getPathMatch(kurallar[0].source)(yol) !== false;
  for (const yol of ['/t', '/t/_', '/t/ofis-a.example.test/iletisim', '/t/ofis-a/x.png']) assert.equal(eslesir(yol), true, yol);
  for (const yol of ['/', '/tarla', '/tum-ilanlar', '/satilik', '/ilan/t', '/admin', '/api/track', '/karay']) assert.equal(eslesir(yol), false, yol);
});
