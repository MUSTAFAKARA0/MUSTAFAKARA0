/**
 * Ofis paneli teması (src/platform/branding/panel-theme.ts) — sahip kararı 29.11.2026: panelde ağırlık ofis rengi.
 * Her ofis renginde (sabit küme + tohumlu rastgele 1.500 renk; beyaz, siyah, gri, parlak sarı, saf kanallar dahil)
 * açık ve koyu temada tüm metin/zemin çiftleri ≥ 4,5:1, metin dışı öğeler ≥ 3:1. Çıktı yalnız #rrggbb (CSS enjeksiyonu yok).
 * buildTheme (ofis siteleri, site simgesi) bu dosyadan etkilenmez: çıktısı sabit girdilerde kilitlidir.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { buildPanelTheme, panelThemeCss, panelThemeDeclarations } from '@/platform/branding/panel-theme';
import { buildTheme, contrastRatio } from '@/platform/branding/theme';

const require = createRequire(import.meta.url);

function pairs() {
  const P = [];
  const add = (f, b, m) => P.push([f, b, m]);
  for (const b of ['bg', 'bg2', 'bg3', 'surf', 'surf2', 'brandSoft']) for (const f of ['ink', 'ink2', 'ink3', 'brandInk', 'brandText']) add(f, b, 4.5);
  add('onBrand', 'brand', 4.5); add('onBrand', 'brandHover', 4.5);
  for (const b of ['sunSoft', 'surf', 'bg2', 'bg3']) add('sunInk', b, 4.5);
  add('live', 'liveSoft', 4.5);
  for (const b of ['sideBg', 'sideBg2', 'sideAct', 'sideHover']) add('sideInk', b, 4.5);
  for (const b of ['sideBg', 'sideBg2', 'sideHover']) { add('sideInk2', b, 4.5); add('sideInk3', b, 4.5); add('sideHi', b, 3); add('sideFocus', b, 3); }
  add('sideFocus', 'sideAct', 3); add('sideHiFg', 'sideHi', 4.5); add('sideSun', 'sideBg', 3);
  for (const b of ['surf', 'bg2', 'bg3']) for (const f of ['draw', 'sun', 'lineUi']) add(f, b, 3);
  for (const b of ['bg', 'surf', 'bg2', 'bg3', 'brandSoft']) add('focus', b, 3);
  return P;
}
const PAIRS = pairs();

function failures(primary, accent) {
  const bad = [];
  for (const mode of ['light', 'dark']) {
    const t = buildPanelTheme(primary, accent, mode);
    for (const [f, b, min] of PAIRS) {
      const r = contrastRatio(t[f], t[b]);
      if (r < min) bad.push(`${primary}/${accent} ${mode} ${f}/${b} ${r.toFixed(2)} < ${min}`);
    }
  }
  return bad;
}

const FIXED = ['#0e4d45', '#1d3a6b', '#a33523', '#f2c230', '#ffffff', '#000000', '#808080', '#777777', '#ff0000', '#00ff00', '#0000ff',
  '#ffff00', '#00ffff', '#ff00ff', '#004cfa', '#f5f5f5', '#111111', '#c9a45c', '#3fb5a3'];

describe('panel-theme: kontrast (her ofis renginde AA)', () => {
  test('sabit küme (Elvankent, lacivert, kırmızı, sarı, beyaz, siyah, gri, saf kanallar) × açık/koyu', () => {
    const bad = FIXED.flatMap((p) => failures(p, '#b5813a'));
    assert.deepEqual(bad, []);
  });
  test('tohumlu rastgele 1.500 renk çifti × açık/koyu', () => {
    let s = 20261129;
    const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    const hex = () => `#${Math.floor(rnd() * 0xffffff).toString(16).padStart(6, '0')}`;
    const bad = [];
    for (let i = 0; i < 1500 && bad.length < 5; i++) bad.push(...failures(hex(), hex()));
    assert.deepEqual(bad.slice(0, 5), []);
  });
  test('grafik paleti (--pn-c1..c6) ofis renginden türer: sabit palet yok, her seri grafik zeminlerinde ≥ 3:1, renkli ofiste altısı farklı', () => {
    let s = 20261217;
    const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    const hex = () => `#${Math.floor(rnd() * 0xffffff).toString(16).padStart(6, '0')}`;
    const bad = [];
    const inputs = [...FIXED.map((p) => [p, '#b5813a']), ...FIXED.map((p) => [p, p]), ...Array.from({ length: 600 }, () => [hex(), hex()])];
    for (const [p, a] of inputs) {
      for (const mode of ['light', 'dark']) {
        const t = buildPanelTheme(p, a, mode);
        const cs = [t.c1, t.c2, t.c3, t.c4, t.c5, t.c6];
        for (const [i, c] of cs.entries()) for (const b of ['surf', 'bg2', 'bg3']) if (contrastRatio(c, t[b]) < 3) bad.push(`${p}/${a} ${mode} c${i + 1}/${b} ${contrastRatio(c, t[b]).toFixed(2)}`);
        if (t.c1 !== t.draw || t.c3 !== t.sun) bad.push(`${p}/${a} ${mode} c1/c3 ana ve vurgu rengi değil`);
      }
    }
    assert.deepEqual(bad.slice(0, 5), []);
    // iki farklı ofis: palet ofisle birlikte değişir; KARAYS'in sabit grafik renkleri kullanılmaz
    const green = buildPanelTheme('#0e4d45', '#b5813a', 'light');
    const wine = buildPanelTheme('#8b2232', '#c9962b', 'light');
    for (const k of ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']) assert.notEqual(green[k], wine[k], k);
    for (const t of [green, wine]) {
      const cs = [t.c1, t.c2, t.c3, t.c4, t.c5, t.c6];
      assert.equal(new Set(cs).size, 6);
      for (const fixed of ['#004cfa', '#75a7ff', '#16b8a6', '#8b78f6', '#e9a23b', '#18b889']) assert.ok(!cs.includes(fixed), fixed);
    }
    assert.match(panelThemeDeclarations(green), /;--pn-c1:#[0-9a-f]{6};--pn-c2:#[0-9a-f]{6};--pn-c3:#[0-9a-f]{6};--pn-c4:#[0-9a-f]{6};--pn-c5:#[0-9a-f]{6};--pn-c6:#[0-9a-f]{6}$/);
  });
  test('sabit lacivert yok: panel temasının kaynağında ve panel.css içinde KARAYS laciverti/mavisi yazılı değil; yan menü ofis rengiyle değişir', () => {
    const fs = require('node:fs');
    for (const f of ['src/platform/branding/panel-theme.ts', 'src/app/admin/panel.css']) {
      const src = fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      assert.doesNotMatch(src, /#14213d|#1b2c4b|#004cfa|#003cc7/i, f);
    }
    const sides = ['#0e4d45', '#8b2232', '#1d3a6b', '#6b3fa0'].map((p) => buildPanelTheme(p, null, 'light').sideBg);
    assert.equal(new Set(sides).size, 4);
  });
  test('parlak ofis rengi açık temada krem yan menü + doygun aktif öğe; koyu renkte derin ton', () => {
    assert.equal(buildPanelTheme('#f2c230', null, 'light').sideLight, true);
    assert.equal(buildPanelTheme('#0e4d45', null, 'light').sideLight, false);
    assert.equal(buildPanelTheme('#f2c230', null, 'dark').sideLight, false);
  });
});

describe('panel-theme: güvenlik ve geriye uyum', () => {
  test('geçersiz/zararlı girdi varsayılana düşer; çıktı yalnız #rrggbb', () => {
    for (const evil of [null, undefined, '', 'red', '#fff', '#12345g', '#0e4d45;}body{display:none', 'url(x)', '#0E4D45 ']) {
      const t = buildPanelTheme(evil, evil, 'light');
      for (const [k, v] of Object.entries(t)) if (typeof v === 'string' && k !== 'mode') assert.match(v, /^#[0-9a-f]{6}$/, `${k}=${v}`);
    }
    const css = panelThemeCss('#0e4d45;}*{x:y', 'x', '[data-org-theme="a"]');
    assert.doesNotMatch(css, /x:y|url\(|;}\*/);
    assert.match(panelThemeDeclarations(buildPanelTheme('#a33523', null)), /^--pn-bg:#[0-9a-f]{6}(;--pn-[a-z0-9-]+:#[0-9a-f]{6})+$/);
  });
  test('koyu blok org kapsamına html[data-theme=dark] önekiyle yazılır (portal kapsamı dahil)', () => {
    const css = panelThemeCss('#1d3a6b', '#c58a22', '[data-org-theme="o1"],body:has([data-org-theme="o1"])');
    assert.ok(css.includes(`html[data-theme='dark'] [data-org-theme="o1"],html[data-theme='dark'] body:has([data-org-theme="o1"]){`));
  });
  test('buildTheme (ofis siteleri) değişmedi: sabit girdilerde bayt bayt aynı', () => {
    assert.deepEqual(buildTheme('#0e4d45', '#b5813a'), {
      primary: '#0e4d45', primaryFg: '#ffffff', primaryHover: '#0c423b', primaryInk: '#0e4d45', primarySoft: '#e9efee',
      accent: '#b5813a', accentFg: '#141a18', accentInk: '#8c642d', accentSoft: '#f5ede3',
    });
  });
});

describe('panel-theme: başlık şeridi (AdminPageHeader) yerel eşlemesi', () => {
  const css = require('node:fs').readFileSync(new URL('../../src/app/admin/panel.css', import.meta.url), 'utf8');
  const block = css.slice(css.indexOf(':is(.pn-mast, .pn-plan) {'), css.indexOf('}', css.indexOf(':is(.pn-mast, .pn-plan) {')));
  test('şeritteki ks-pill zeminleri şeridin çiftlerine eşlenir (accent → side-act, neutral → side-hover)', () => {
    assert.match(block, /--ks-accent-soft: var\(--pn-side-act\);/);
    assert.match(block, /--ks-accent-text: var\(--pn-side-ink\);/);
    assert.match(block, /--ks-bg-sunken: var\(--pn-side-hover\);/);
    assert.match(block, /--ks-text-secondary: var\(--pn-side-ink-2\);/);
  });
  test('D2: ikincil yazı (sideInk2/3) hiçbir şerit/ray zemininde sideAct üstüne düşmez; parıltı side-hover tonundadır; saydam yazı düzdür', () => {
    // sideInk2/sideAct bazı parlak ofis renklerinde (ör. #3fb5a3, #c9962b, #c9a45c açık tema) < 4,5:1 olduğu için bu çift
    // arayüzde KULLANILMAZ: şerit, plan kartı ve ray parıltısı side-act yerine side-hover (sideInk2/sideHover ≥ 7:1) kullanır
    assert.doesNotMatch(css, /var\(--pn-side-act\), transparent/);
    assert.match(css, /\.pn-mast \.text-foreground\\\/80 \{\s*color: var\(--pn-side-ink\);/);
    // Etkin öğe zemininde (sideAct) yalnız birincil yazı: rayda seçili düğme ve şeritteki accent etiket
    assert.match(css, /\.pn-rail__btn\[data-active='true'\] \{\s*background: var\(--pn-side-act\);\s*color: var\(--pn-side-ink\);/);
    const bad = [];
    for (const p of [...FIXED, '#8b2232', '#c9962b', '#2c5f2d']) for (const mode of ['light', 'dark']) {
      const t = buildPanelTheme(p, '#b5813a', mode);
      for (const [f, b, min] of [['sideInk2', 'sideHover', 4.5], ['sideInk3', 'sideHover', 4.5], ['sideInk', 'sideAct', 4.5], ['sideInk2', 'sideBg2', 4.5]]) {
        const r = contrastRatio(t[f], t[b]);
        if (r < min) bad.push(`${p} ${mode} ${f}/${b} ${r.toFixed(2)}`);
      }
    }
    assert.deepEqual(bad, []);
  });
  test('şerit çiftleri (sideInk/sideAct, sideInk2/sideHover, sideInk/sideHover, sideHiFg/sideHi) her örnek ofis renginde ≥ 4,5:1', () => {
    const bad = [];
    for (const p of [...FIXED, '#8b2232', '#c9962b', '#2c5f2d']) for (const mode of ['light', 'dark']) {
      const t = buildPanelTheme(p, '#b5813a', mode);
      for (const [f, b] of [['sideInk', 'sideAct'], ['sideInk2', 'sideHover'], ['sideInk', 'sideHover'], ['sideHiFg', 'sideHi'], ['sideInk2', 'sideBg']]) {
        const r = contrastRatio(t[f], t[b]);
        if (r < 4.5) bad.push(`${p} ${mode} ${f}/${b} ${r.toFixed(2)}`);
      }
    }
    assert.deepEqual(bad, []);
  });
});

describe('Panel kapsam işareti (html[data-org-panel])', () => {
  const read = (f) => require('node:fs').readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
  const css = read('src/app/admin/panel.css').replace(/\/\*[\s\S]*?\*\//g, '');

  test('alt öğe kuralı body:has(…) ile yazılmaz: gövdeye her eklemede bütün sayfanın stili yeniden hesaplanırdı', () => {
    // Yalnız gövdenin kendisini hedefleyen belirteç blokları kalabilir
    assert.deepEqual(css.match(/:has\(\[data-org-theme\]\)\s+[^\s{,][^{,]*/g) ?? [], []);
    assert.ok((css.match(/\[data-surface='panel'\]\[data-org-panel\]/g) ?? []).length > 100);
  });

  test('işareti panel düzeni yazar (ilk boyamadan önce betik, yumuşak geçişte bileşen) ve çıkışta kaldırır', () => {
    const layout = read('src/app/admin/(panel)/layout.tsx');
    assert.ok(layout.indexOf('ORG_PANEL_SCOPE_SCRIPT }') < layout.indexOf('<AdminShell'));
    assert.match(layout, /<OrgPanelScope \/>/);
    const scope = read('src/components/admin/org-panel-scope.tsx');
    assert.match(scope, /useLayoutEffect/);
    assert.match(scope, /return \(\) => document\.documentElement\.removeAttribute\(ORG_PANEL_ATTR\)/);
    assert.match(read('src/lib/org-panel-scope.ts'), /ORG_PANEL_ATTR = 'data-org-panel'/);
  });
});
