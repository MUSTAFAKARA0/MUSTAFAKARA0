/**
 * Ofis paneli teması (src/platform/branding/panel-theme.ts) — sahip kararı 29.11.2026: panelde ağırlık ofis rengi.
 * Her ofis renginde (sabit küme + tohumlu rastgele 1.500 renk; beyaz, siyah, gri, parlak sarı, saf kanallar dahil)
 * açık ve koyu temada tüm metin/zemin çiftleri ≥ 4,5:1, metin dışı öğeler ≥ 3:1. Çıktı yalnız #rrggbb (CSS enjeksiyonu yok).
 * buildTheme (ofis siteleri, site simgesi) bu dosyadan etkilenmez: çıktısı sabit girdilerde kilitlidir.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPanelTheme, panelThemeCss, panelThemeDeclarations } from '@/platform/branding/panel-theme';
import { buildTheme, contrastRatio } from '@/platform/branding/theme';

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
  test('APEX: yan menü her ofisin kendi renginden türer (sabit lacivert yok); zemin/metin nötr; yazı ≥ 9:1', () => {
    const seen = new Set();
    for (const p of ['#f2c230', '#0e4d45', '#004cfa', '#a33523', '#ffffff']) {
      const t = buildPanelTheme(p, null, 'light');
      assert.equal(t.sideLight, false, p);
      assert.notEqual(t.sideBg, '#14213d', p);
      assert.ok(contrastRatio(t.sideInk, t.sideBg) >= 9, `${p} yan menü yazısı`);
      assert.ok(contrastRatio(t.sideInk, t.sideBg2) >= 9, `${p} yan menü alt ton`);
      assert.equal(t.bg2, '#f5f7fb', p);
      assert.equal(t.line, '#dce2eb', p);
      seen.add(t.sideBg);
    }
    assert.equal(seen.size, 5, 'her ofis rengi farklı yan menü verir');
    const green = buildPanelTheme('#0e4d45', null, 'light').sideBg;
    assert.ok(parseInt(green.slice(3, 5), 16) > parseInt(green.slice(1, 3), 16), 'yeşil ofiste yeşil tonlu menü');
    const red = buildPanelTheme('#a33523', null, 'light').sideBg;
    assert.ok(parseInt(red.slice(1, 3), 16) > parseInt(red.slice(5, 7), 16), 'kırmızı ofiste kırmızı tonlu menü');
    assert.equal(buildPanelTheme(null, null, 'light').brand, '#004cfa');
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
