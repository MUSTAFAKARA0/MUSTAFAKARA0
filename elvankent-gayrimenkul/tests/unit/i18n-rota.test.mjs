/**
 * İngilizce ofis sitesi rotası (/en): proxy yazımı, gizlilik başlıkları, dil öneki, varsayılan kapalı ayar.
 * proxy() gerçekten çalıştırılır (kaynak metni aranmaz).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { register } from 'node:module';

register('data:text/javascript,' + encodeURIComponent(`export const resolve = (s, c, n) => n(/^next\\/(server|headers|navigation|cache)$/.test(s) ? s + '.js' : s, c)`));
const { proxy } = await import('@/proxy');
const { NextRequest } = (await import('next/server.js')).default;
const { dildekiYol, dilliYol, dilYolu } = await import('@/i18n/yol');
const { dilAnahtari, kiraciParcasi } = await import('@/platform/tenant/dil-anahtari');
const { isValidTenantKey } = await import('@/platform/tenant/host');
const { stripTenantPrefix } = await import('@/platform/tenant/public-path');
const { headerSchema, parseSiteConfig } = await import('@/site-config/schema');
const { tokenFromLegacyPath, maskPresentationPath } = await import('@/modules/presentations/core');
const { isNavItemActive } = await import('@/components/layout/nav-active');

const HOST = 'ornek-ofis.test';
const run = (path, headers = {}) => proxy(new NextRequest(`http://${HOST}${path}`, { headers: { host: HOST, ...headers } }));
const target = (r) => {
  const to = r.headers.get('x-middleware-rewrite');
  return to && new URL(to).pathname;
};
const sent = (r, name) => r.headers.get(`x-middleware-request-${name}`);
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

describe('I18N-R proxy', () => {
  test('Türkçe iç yollar değişmez; /en aynı sayfaya en~{kiracı} anahtarıyla gider', async () => {
    for (const p of ['/', '/satilik', '/ilan/x-1', '/iletisim', '/envanter', '/en-iyi-ilanlar', '/EN/satilik']) {
      const r = await run(p);
      assert.equal(target(r), `/t/${HOST}${p === '/' ? '' : p}`, p);
      assert.equal(sent(r, 'x-site-locale'), 'tr', p);
    }
    for (const [p, to] of [['/en', ''], ['/en/satilik', '/satilik'], ['/en/ilan/x-1', '/ilan/x-1'], ['/en/og', '/og']]) {
      const r = await run(p);
      assert.equal(target(r), `/t/en~${HOST}${to}`, p);
      assert.equal(sent(r, 'x-site-locale'), 'en', p);
      assert.equal(sent(r, 'x-tenant-key'), HOST, p);
    }
  });

  test('sorgu (filtreler) korunur', async () => {
    assert.equal(new URL((await run('/en/ilanlar?oda=3-1&min=1')).headers.get('x-middleware-rewrite')).search, '?oda=3-1&min=1');
  });

  test('/en altında karşılığı olmayan yollar İngilizceye çevrilmez (bugünkü 404 yolu sürer)', async () => {
    for (const p of ['/en/robots.txt', '/en/sitemap.xml', '/en/site-haritasi-xml', '/en/manifest.webmanifest', '/en/site-icon', '/en/site-icon/apple', '/en/onizleme/ilan/1', '/en/admin', '/en/admin/giris', '/en/api/track', '/en/platform', '/en/t/x'])
      assert.equal(target(await run(p)), `/t/${HOST}${p}`, p);
  });

  test('istemcinin gönderdiği x-site-locale her dalda ezilir', async () => {
    for (const p of ['/satilik', '/api/track', '/admin/giris']) assert.equal(sent(await run(p, { 'x-site-locale': 'en' }), 'x-site-locale'), 'tr', p);
    assert.equal(sent(await run('/en/satilik', { 'x-site-locale': 'tr' }), 'x-site-locale'), 'en');
  });

  test('dil yalnız adresten gelir: Accept-Language, ülke başlığı ve çerez yönlendirme üretmez, yolu değiştirmez', async () => {
    const r = await run('/satilik', { 'accept-language': 'en-GB,en;q=0.9', 'x-vercel-ip-country': 'GB', 'cf-ipcountry': 'GB', cookie: 'eg:dil=en; NEXT_LOCALE=en' });
    assert.equal(r.headers.get('location'), null);
    assert.equal(target(r), `/t/${HOST}/satilik`);
  });

  test('GİZLİLİK: /en/s ve /en/koleksiyon/* başlıkları Türkçe karşılığıyla birebir aynı', async () => {
    const visible = (r) => Object.fromEntries([...r.headers].filter(([k]) => !k.startsWith('x-middleware-')));
    for (const p of ['/s', '/koleksiyon', '/koleksiyon/ORNEK_ANAHTAR_0123456789abcdef', '/satilik', '/iletisim', '/ilan/x', '/sx', '/koleksiyonlar']) {
      assert.deepEqual(visible(await run(`/en${p}`)), visible(await run(p)), p);
    }
    for (const p of ['/en/s', '/en/koleksiyon/ORNEK_ANAHTAR_0123456789abcdef']) {
      const h = (await run(p)).headers;
      assert.equal(h.get('referrer-policy'), 'no-referrer', p);
      assert.equal(h.get('x-robots-tag'), 'noindex, nofollow', p);
      assert.equal(h.get('cache-control'), 'private, no-store', p);
    }
    assert.equal((await run('/en/satilik')).headers.get('referrer-policy'), null);
  });

  test('GİZLİLİK: sunum anahtarı /en altında da ölçüme ve hata raporuna gitmez, eski bağlantı çözülür', () => {
    const TOKEN = 'A'.repeat(43);
    assert.equal(tokenFromLegacyPath(`/en/koleksiyon/${TOKEN}`), tokenFromLegacyPath(`/koleksiyon/${TOKEN}`));
    assert.equal(maskPresentationPath(`/en/koleksiyon/${TOKEN}`), '/en/koleksiyon/[gizli]');
    const insights = read('src/components/common/vercel-insights.tsx');
    assert.ok(insights.indexOf('path = dilYolu(path).path;') > 0 && insights.indexOf('path = dilYolu(path).path;') < insights.indexOf("return path === '/s'"));
    assert.match(read('src/components/presentation/presentation-view.tsx'), /\} = dilYolu\(window\.location\.pathname\);[\s\S]*?\.exec\(path\)/);
  });
});

describe('I18N-R yol işlevleri', () => {
  test('dilYolu: önek yalnız bütün parça ise dildir', () => {
    assert.deepEqual(dilYolu('/en'), { locale: 'en', path: '/' });
    assert.deepEqual(dilYolu('/en/ilan/x'), { locale: 'en', path: '/ilan/x' });
    for (const p of ['/', '/enx', '/ilan/en', '/en-x']) assert.deepEqual(dilYolu(p), { locale: 'tr', path: p });
  });
  test('dilliYol: Türkçede aynen; İngilizcede önek, sorgu ve # korunur; iki kez uygulanınca aynı', () => {
    const all = ['/', '/satilik', '/ilanlar?oda=3-1#sonuc', '/?q=a', 'https://a.test/x', '//a.test', 'tel:+90', 'mailto:a@b.c', '#icerik', '/admin', '/api/x', '/kvkk', '/gizlilik-politikasi', '/cerez-politikasi', '/kullanim-kosullari'];
    for (const h of all) {
      assert.equal(dilliYol('tr', h), h);
      assert.equal(dilliYol('en', dilliYol('en', h)), dilliYol('en', h), h);
    }
    assert.deepEqual(all.map((h) => dilliYol('en', h)), ['/en', '/en/satilik', '/en/ilanlar?oda=3-1#sonuc', '/en?q=a', ...all.slice(4)]);
    // Dil seçici aynı sayfanın karşılığına gider: yasal sayfada da
    assert.equal(dildekiYol('en', '/kvkk'), '/en/kvkk');
  });
  test('iç anahtar: gidiş-dönüş; dili çözmeyen rota için geçersiz anahtardır (kapalı varsayılan)', () => {
    for (const k of ['ofis', 'ornek.com', '_']) {
      assert.deepEqual(dilAnahtari(decodeURIComponent(kiraciParcasi(k, 'en'))), { key: k, locale: 'en' });
      assert.deepEqual(dilAnahtari(kiraciParcasi(k, 'tr')), { key: k, locale: 'tr' });
      assert.equal(kiraciParcasi(k, 'tr'), encodeURIComponent(k));
      assert.equal(isValidTenantKey(`en~${k}`), false);
    }
  });
  test('stripTenantPrefix: sunucu (iç yol) ve tarayıcı (dış yol) aynı sonucu verir; menü etkinliği aynı', () => {
    for (const p of ['/', '/satilik', '/ilan/x', '/bolgeler/y']) {
      const dis = p === '/' ? '/en' : `/en${p}`;
      const ic = `/t/en~ofis${p === '/' ? '' : p}`;
      for (const v of [dis, ic, `/t/en%7Eofis${p === '/' ? '' : p}`, `/t/ofis${p === '/' ? '' : p}`]) assert.equal(stripTenantPrefix(v), p, v);
    }
    assert.equal(stripTenantPrefix('/t/en~ofis/en/x'), stripTenantPrefix('/en/en/x'));
    assert.equal(isNavItemActive('/en/satilik-daire', { href: '/satilik', label: 'x' }), true);
  });
});

describe('I18N-R ofis ayarı ve kapı', () => {
  test('varsayılan KAPALI; bozuk değer yalnız dili kapatır, üst bölümün geri kalanı korunur', () => {
    assert.deepEqual(headerSchema.parse({}).languages, []);
    assert.deepEqual(parseSiteConfig({}).header.languages, []);
    assert.deepEqual(parseSiteConfig({ header: { sticky: false } }).header.languages, []);
    for (const languages of ['en', ['de'], ['en', 'en'], null, 1]) {
      const h = parseSiteConfig({ header: { sticky: false, height: 'compact', languages } }).header;
      assert.deepEqual([h.languages, h.sticky, h.height], [[], false, 'compact'], JSON.stringify(languages));
    }
    assert.deepEqual(parseSiteConfig({ header: { languages: ['en'] } }).header.languages, ['en']);
  });
  test('kapı tek yerdedir: kiracı sitesinin bütün sayfa ve rotaları dili çözen yükleyicilerden geçer', () => {
    const dir = new URL('../../src/app/t/[tenant]/', import.meta.url);
    const files = readdirSync(dir, { recursive: true }).filter((f) => /(page|route)\.tsx?$/.test(f));
    assert.ok(files.length > 20);
    for (const f of files) {
      const src = readFileSync(new URL(f, dir), 'utf8');
      // getTenant 'en~…' anahtarını tanımaz (null → 404); öteki üçü ayarı denetler
      assert.match(src, /requireSiteTenant\(|siteTenantForRoute\(|publicTenantForRoute\(|contentPageMetadata\(|\bgetTenant\(/, f);
    }
    const load = read('src/site-config/load.ts');
    assert.match(load, /if \(!tenant \|\| kapali\) notFound\(\);/);
    assert.match(load, /if \(!\(await ingilizceAcik\(base\)\)\) return \{ tenant, kapali: true, locale: 'tr' \};/);
  });
  test('loading.tsx bulunan her rotada akıştan önce 404 verebilen düzen vardır', () => {
    const dir = new URL('../../src/app/t/[tenant]/', import.meta.url);
    const loading = readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('loading.tsx'));
    assert.equal(loading.length, 4);
    for (const f of loading) {
      const layout = new URL(f.replace('loading.tsx', 'layout.tsx'), dir);
      assert.ok(existsSync(layout), f);
      assert.match(readFileSync(layout, 'utf8'), /await requireSiteTenant\(/);
    }
  });
  test('sayfa ve düzenler dili istek başlığından okumaz (ISR bozulur)', () => {
    for (const f of ['src/app/t/[tenant]/layout.tsx', 'src/app/t/[tenant]/not-found.tsx', 'src/i18n/sunucu.ts']) assert.doesNotMatch(read(f), /from 'next\/headers'/, f);
  });
});
