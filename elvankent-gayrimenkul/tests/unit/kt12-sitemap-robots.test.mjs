// KT-12: site haritası iç rotası (P1-1) ve site düzeyindeki noindex kararının tüm sayfalarda korunması (P1-2)
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
const read = (p) => readFileSync(path.join(root, p), 'utf8');

describe('KT-12 P1-1 site haritası iç rotası', () => {
  test('KS-01 yalnız /sitemap.xml iç rotaya çevrilir', async () => {
    const { sitemapInternalPath, SITEMAP_INTERNAL_PATH } = await import('@/platform/tenant/host');
    assert.equal(SITEMAP_INTERNAL_PATH, '/site-haritasi-xml');
    assert.equal(sitemapInternalPath('/sitemap.xml'), '/site-haritasi-xml');
    for (const p of ['/', '/robots.txt', '/manifest.webmanifest', '/ilanlar', '/sitemap.xml/x', '/ilan/sitemap.xml', '/SITEMAP.XML']) assert.equal(sitemapInternalPath(p), p);
  });
  test('KS-02 iç rota adı "sitemap" içermez; eski meta veri adlı klasör yok', () => {
    assert.equal(existsSync(path.join(root, 'src/app/t/[tenant]/sitemap.xml')), false);
    assert.ok(existsSync(path.join(root, 'src/app/t/[tenant]/site-haritasi-xml/route.ts')));
    assert.doesNotMatch('/site-haritasi-xml', /sitemap/i);
  });
  test('KS-03 proxy iç adresi dışarıya 404 verir ve kiracı yeniden yazımından ÖNCE kontrol eder', () => {
    const src = read('src/proxy.ts');
    const guard = src.indexOf('if (isUnderPath(pathname, SITEMAP_INTERNAL_PATH)) return notFound();');
    const rewrite = src.indexOf('destination.pathname = `/t/${kiraciParcasi(tenantKey, locale)}${internalPath');
    assert.ok(guard > 0 && rewrite > guard);
  });
  test('KS-04 site haritası yalnız kiracının yayındaki, çöpte olmayan, demo olmayan ilanlarını okur; adresler kaçışlı', () => {
    const q = read('src/modules/properties/queries.ts');
    const fn = q.slice(q.indexOf('export async function getSitemapProperties'), q.indexOf('export async function getSitemapProperties') + 600);
    for (const s of [".eq('organization_id', orgId)", ".eq('status', 'published')", ".is('deleted_at', null)", ".eq('is_demo', false)"]) assert.ok(fn.includes(s), s);
    const route = read('src/app/t/[tenant]/site-haritasi-xml/route.ts');
    assert.match(route, /if \(!tenant\) return new Response\('Not found', \{ status: 404 \}\);/);
    assert.match(route, /<loc>\$\{escapeXml\(tenantUrl\(tenant, e\.path\)\)\}<\/loc>/);
    assert.match(route, /'Content-Type': 'application\/xml; charset=utf-8'/);
  });
});

describe('KT-12 P1-2 site düzeyindeki noindex', () => {
  test('KS-05 siteNoindex: önizleme, demo/önizleme ortamı, bakım ve ofis ayarı her biri siteyi kapatır', async () => {
    const { siteNoindex } = await import('@/modules/seo/site-metadata');
    const open = { indexable: true, active: true, preview: false, seo: { robots: 'index' } };
    assert.equal(siteNoindex(open), false);
    assert.equal(siteNoindex({ ...open, preview: true }), true, 'önizleme');
    assert.equal(siteNoindex({ ...open, indexable: false }), true, 'demo / önizleme ortamı');
    assert.equal(siteNoindex({ ...open, active: false }), true, 'bakım / yayında değil');
    assert.equal(siteNoindex({ ...open, seo: { robots: 'noindex' } }), true, 'ofis ayarı');
  });
  test('KS-06 pageRobots: kapalı site her zaman noindex, nofollow; açık sitede sayfa kararı; ikisi yoksa anahtar yazılmaz', async () => {
    const { pageRobots } = await import('@/modules/seo/site-metadata');
    assert.deepEqual(pageRobots(true, null), { robots: { index: false, follow: false } });
    assert.deepEqual(pageRobots(true, { index: false, follow: true }), { robots: { index: false, follow: false } });
    assert.deepEqual(pageRobots(true, { index: false, follow: false, nocache: true }), { robots: { index: false, follow: false, nocache: true } });
    assert.deepEqual(pageRobots(false, { index: false, follow: true }), { robots: { index: false, follow: true } });
    const none = pageRobots(false, null);
    assert.deepEqual(none, {});
    assert.equal('robots' in none, false);
  });
  test('KS-07 kiracı sayfalarında düzen kararını silen "robots: … : undefined" yok; kendi kararını veren sayfalar pageRobots kullanır', () => {
    const dir = path.join(root, 'src/app/t/[tenant]');
    const files = [];
    const walk = (d) => { for (const f of readdirSync(d)) { const p = path.join(d, f); if (statSync(p).isDirectory()) walk(p); else if (f === 'page.tsx') files.push(p); } };
    walk(dir);
    const PRIVATE = ['onizleme', `${path.sep}s${path.sep}`, 'koleksiyon']; // her durumda noindex, nofollow
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      assert.doesNotMatch(src, /robots:[^\n]*:\s*undefined/, f);
      if (PRIVATE.some((p) => f.includes(p))) continue;
      if (/robots:/.test(src)) assert.fail(`${path.relative(root, f)}: robots doğrudan yazılmış; pageRobots kullanılmalı`);
    }
    for (const f of ['[slug]', 'ilan/[slug]', 'bolgeler/[slug]', 'blog/[slug]', 'favoriler', 'karsilastir']) {
      const src = read(`src/app/t/[tenant]/${f}/page.tsx`);
      assert.match(src, /pageRobots\(await siteIsNoindex\(tenant\)/, f);
    }
  });
  test('KS-08 meta robots ve X-Robots-Tag aynı karar: demo / önizleme ortamında başlık noindex, nofollow; sayfa da nofollow', () => {
    const cfg = read('next.config.ts');
    assert.match(cfg, /const robots = isIndexable\(\) \? \[\] : \[\{ key: 'X-Robots-Tag', value: 'noindex, nofollow' \}\];/);
    const load = read('src/site-config/load.ts');
    assert.match(load, /siteNoindex\(\{ indexable: isIndexable\(\), active: view\.status === 'active', preview: view\.preview, seo: view\.config\.seo, ownAddress: tenant\.siteAddress !== null \}\)/);
    const layout = read('src/app/t/[tenant]/layout.tsx');
    assert.match(layout, /indexable: isIndexable\(\),\n\s+active: view\.status === 'active',\n\s+preview: view\.preview,\n\s+ownAddress: tenant\.siteAddress !== null,/);
  });
});
