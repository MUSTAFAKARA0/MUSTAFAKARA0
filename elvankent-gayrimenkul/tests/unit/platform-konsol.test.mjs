/**
 * KARAYS platform konsolu (PR-4 / UI-09b): stil kapsamı, uydurma sayı yok, menü etiketleri/adresleri değişmedi, hareket (seçicisiz).
 * Çalıştırma: npm run test:unit
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { turkceKaynak } from '../support/turkce-kaynak.mjs';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { motionBootScript } from '../../src/lib/motion/level.ts';

const ROOT = new URL('../..', import.meta.url).pathname;
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
const walk = (d) => readdirSync(d).flatMap((n) => (statSync(path.join(d, n)).isDirectory() ? walk(path.join(d, n)) : [path.join(d, n)]));

describe('Platform konsolu: stil kapsamı', () => {
  const css = read('src/app/platform/konsol.css').replace(/\/\*[\s\S]*?\*\//g, '');
  test('PK-01 konsol.css yalnızca platform kök layout\'u tarafından içe aktarılır', () => {
    const users = walk(path.join(ROOT, 'src')).filter((f) => /\.(tsx?|css)$/.test(f) && /import\s+'[^']*platform\/konsol\.css'/.test(readFileSync(f, 'utf8'))).map((f) => path.relative(ROOT, f));
    assert.deepEqual(users, ['src/app/platform/layout.tsx']);
    for (const f of ['src/app/admin/layout.tsx', 'src/app/karay/layout.tsx', 'src/app/t/[tenant]/layout.tsx', 'src/app/site-onizleme/layout.tsx']) assert.doesNotMatch(read(f), /konsol\.css/, f);
  });
  test('PK-02 her üst düzey kural html[data-surface=\'platform\'] .konsol kapsamında (veya yalnız html[data-surface=platform] .konsol alt ağacında)', () => {
    const tops = [...css.matchAll(/(^|\})\s*([^{}@]+)\{/g)].map((m) => m[2].trim()).filter((s) => !s.startsWith('&') && !s.startsWith(':') && !/^(from|to)$/.test(s) && !/^\d/.test(s));
    const loose = tops.filter((sel) => !sel.startsWith("html[data-surface='platform']"));
    assert.deepEqual(loose, [], 'kapsam dışı seçici');
  });
  test('PK-03 ham renk yalnız --k-* belirteçlerinde; harici url()/@import yok; belge köküne (body/:root) yazılmaz', () => {
    assert.doesNotMatch(css, /@import|url\(/);
    // --k-* ham palet bloğundan sonra (anlamsal eşleme ve kurallar) ham #renk yalnız beyaz --inverse-foreground
    const afterTokens = css.slice(css.indexOf('--background:')).replace('--inverse-foreground: #ffffff;', '');
    assert.doesNotMatch(afterTokens, /#[0-9a-fA-F]{3,8}\b/);
    assert.doesNotMatch(css, /(^|[\s,])(body|:root)\s*[{,]/m);
  });
  test('PK-04 ofis paneli ve kiracı sınıfları sızmaz: panel.css platform seçici içermez, konsol.css pn-* panel kapsamını yeniden tanımlamaz', () => {
    assert.doesNotMatch(read('src/app/admin/panel.css'), /\.konsol|data-surface='platform'/);
    assert.doesNotMatch(css, /data-surface='panel'|data-org-theme/);
    assert.match(read('src/components/common/root-document.tsx'), /surface\?: 'panel' \| 'platform'/);
  });
  test('PK-05 route düzeyinde loading.tsx yok (AT-08); genel bakış Suspense + marka iskeleti kullanır', () => {
    assert.equal(existsSync(path.join(ROOT, 'src/app/platform/(konsol)/loading.tsx')), false);
    const page = read('src/app/platform/(konsol)/page.tsx');
    assert.match(page, /<Suspense fallback=\{<KonsolSkeleton \/>\}>/);
    assert.match(read('src/components/platform/konsol-skeleton.tsx'), /karays-amblem/);
  });
  test('PK-06 koyu tema ve KARAYS stilleri kiracıya geçmez: konsol kabuğu yalnız .konsol; data-theme yazılmaz', () => {
    for (const f of ['src/app/platform/layout.tsx', 'src/app/platform/(konsol)/layout.tsx']) assert.doesNotMatch(read(f), /data-theme|ky:admin|ADMIN_THEME/, f);
    assert.match(read('src/app/platform/layout.tsx'), /surface="platform"/);
  });
});

describe('Platform konsolu: menü ve içerik', () => {
  test('PK-07 menü etiketleri ve adresleri değişmedi', async () => {
    const nav = await turkceKaynak('src/components/platform/platform-nav.tsx');
    const pairs = [...nav.matchAll(/\{ href: '([^']+)', label: '([^']+)'/g)].map((m) => [m[1], m[2]]);
    assert.deepEqual(pairs, [
      ['/platform', 'Genel bakış'],
      ['/platform/organizasyonlar', 'Organizasyonlar'],
      ['/platform/siteler', 'Web Siteleri'],
      ['/platform/talepler', 'KARAYS talepleri'],
      ['/platform/planlar', 'Planlar ve abonelikler'],
      ['/platform/kullanicilar', 'Tüm kullanıcılar'],
      ['/platform/kayitlar', 'Sistem kayıtları'],
      ['/platform/ayarlar', 'KARAYS ayarları'],
    ]);
    assert.match(nav, /aria-label="Platform menüsü"/);
  });
  test('PK-08 bileşenlerde uydurma sayı / örnek veri yok: sayılar yalnız veriden (formatNumber / alan) gelir', async () => {
    const files = ['office-map.tsx', 'status-badge.tsx', 'konsol-skeleton.tsx', 'platform-nav.tsx', 'org-table.tsx'].map((f) => `src/components/platform/${f}`).concat(['src/app/platform/(konsol)/page.tsx', 'src/app/platform/(konsol)/layout.tsx', 'src/components/platform/konsol-kabugu.tsx']);
    for (const f of files) {
      const src = await turkceKaynak(f);
      assert.doesNotMatch(src, /prototip|Örnek Ofis|lorem|\börnek\b/i, f);
      // JSX metin düğümünde çıplak rakam (ör. ">42<") yok
      assert.doesNotMatch(src, />\s*\d{2,}\s*</, `${f}: sabit sayı`);
    }
    const map = await turkceKaynak('src/components/platform/office-map.tsx');
    assert.match(map, /orgs\.length/);
    assert.match(map, /o\.progress\.done/);
    assert.match(map, /Henüz kayıt yok\./);
  });
  test('PK-09 site durumu yalnız Taslak / Yayında / Bakımda', async () => {
    assert.match(await turkceKaynak('src/components/platform/status-badge.tsx'), /\{ draft: 'Taslak', active: 'Yayında', maintenance: 'Bakımda' \}/);
  });
  test('PK-10 durum rozeti şekille de ayrılır (renk tek başına değil): her müşteri durumu için ayrı data-k kuralı', () => {
    const css = read('src/app/platform/konsol.css');
    for (const k of ['live', 'ready', 'setup', 'invited', 'attention', 'suspended']) assert.match(css, new RegExp(`\\.k-b\\[data-k='${k}'\\]::before|\\.k-b\\[data-k='${k}'\\]\\s*\\{`));
    for (const k of ['ready', 'setup', 'invited', 'attention', 'suspended']) assert.match(css, new RegExp(`\\.k-b\\[data-k='${k}'\\]::before`), `${k}: şekil`);
  });
});

describe('Platform konsolu: hareket anahtarı', () => {
  const run = (script, { stored = {}, reduce = false, width = 1440 } = {}) => {
    const attrs = {};
    const win = { matchMedia: (q) => ({ matches: /reduce/.test(q) ? reduce : true }), innerWidth: width };
    vm.runInNewContext(script, { document: { documentElement: { setAttribute: (k, v) => (attrs[k] = v) }, querySelector: () => null }, window: win, navigator: { hardwareConcurrency: 8 }, localStorage: { getItem: (k) => stored[k] ?? null } });
    return attrs;
  };
  test('PK-11 seçici yok; saklanan tercih etkisiz, azaltılmış harekette 0, dar ekranda en çok 2', () => {
    const s = motionBootScript();
    assert.match(read('src/app/platform/layout.tsx'), /motionBootScript\(\)/);
    assert.equal(run(s, { stored: { 'ky:platform-motion': '1' } })['data-motion'], '2');
    assert.equal(run(s, { reduce: true })['data-motion'], 'off');
    assert.equal(run(s, { width: 390 })['data-motion'], '2');
    assert.ok(!existsSync(path.join(ROOT, 'src/components/platform/motion-select.tsx')));
    assert.doesNotMatch(read('src/app/platform/(konsol)/layout.tsx'), /Hareket seviyesi|MotionSelect/);
  });
});
