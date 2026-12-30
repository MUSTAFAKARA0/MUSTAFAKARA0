/**
 * FK-xx · Form kutuları: her palette kenar ve odak çizgisi zeminle en az 3:1, kutu içi ipucu yazısı en az 4,5:1.
 * Oranlar stil dosyalarındaki gerçek belirteçlerden hesaplanır.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PALETTES } from '@/theme-engine/palettes';
import { siteCss } from '@/theme-engine/tokens';
import { buildAuthTheme, buildPanelTheme } from '@/platform/branding/panel-theme';
import { contrastRatio, mixHex } from '@/platform/branding/theme';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const globals = read('src/app/globals.css');
const enAz = (ad, renk, zeminler, sinir) => {
  for (const [z, hex] of Object.entries(zeminler)) {
    const r = contrastRatio(renk, hex);
    assert.ok(r >= sinir, `${ad} / ${z}: ${r.toFixed(2)} (en az ${sinir})`);
  }
};
/** color-mix(in srgb, var(--a) N%, var(--b)) → [a, N/100, b] */
const karisim = (css, ad) => {
  const m = css.match(new RegExp(`${ad}:[^;]*color-mix\\(in srgb, var\\((--[\\w-]+)\\) (\\d+)%, var\\((--[\\w-]+)\\)\\)`));
  assert.ok(m, `${ad} karışımı bulunamadı`);
  return [m[1], Number(m[2]) / 100, m[3]];
};
const deger = (css, ad) => {
  const v = css.match(new RegExp(`(?:^|[{;\\s])${ad}:\\s*([^;}]+)`))?.[1].trim();
  assert.ok(v, `${ad} yok`);
  return v.startsWith('var(') ? deger(css, v.slice(4, -1)) : v;
};
const [kaynak, pay, zemin] = karisim(globals, '--color-field');

function siteDenetle(ad, css) {
  const v = (n) => deger(css, n);
  const zeminler = { kutu: v('--surface'), sayfa: v('--background') };
  enAz(`${ad} kenar`, mixHex(v(kaynak), v(zemin), pay), zeminler, 3);
  enAz(`${ad} ipucu`, v('--muted-foreground'), { kutu: zeminler.kutu }, 4.5);
  enAz(`${ad} odak`, v('--primary-ink'), zeminler, 3);
  enAz(`${ad} hata kenarı`, v('--danger'), { kutu: zeminler.kutu }, 3);
}

describe('FK-01 ofis siteleri', () => {
  const css = (mode, p, brand = { primary_color: null, accent_color: null }, tokens) =>
    siteCss({ theme: 'klasik', colors: { mode, preset: p.id, scheme: p.scheme, tokens }, typography: {}, style: {} }, brand, true, 'x');
  for (const p of PALETTES) test(`palet ${p.id}`, () => siteDenetle(p.id, css('preset', p)));
  test('ofis renkleri (açık, koyu, parlak)', () => {
    for (const c of ['#ffffff', '#f2c230', '#00ff00', '#111111', '#004cfa']) siteDenetle(c, css('brand', PALETTES[0], { primary_color: c, accent_color: c }));
  });
  test('elle seçilen soluk ikincil yazı', () => siteDenetle('özel', css('custom', PALETTES[0], undefined, { muted: '#c0c0c0' })));
  test('ofis teması olmayan sayfa (globals.css varsayılanı)', () => siteDenetle('varsayılan', globals));
});

describe('FK-02 panel, giriş ve konsol', () => {
  test('ofis paneli ve giriş ekranı: --field-border = --pn-line-ui', () => {
    const panel = read('src/app/admin/panel.css');
    assert.equal(panel.match(/--field-border: var\(--pn-line-ui\);/g).length, 1);
    assert.match(panel, /--field-border: var\(--pn-side-ink-3\);/);
    assert.match(read('src/components/panel/auth-frame.module.css'), /--field-border: var\(--pn-line-ui\);/);
    for (const renk of ['#0e4d45', '#1d3a6b', '#f2c230', '#ffffff', '#000000', '#808080']) {
      for (const [ad, t] of [['açık', buildPanelTheme(renk, '#b5813a', 'light')], ['koyu', buildPanelTheme(renk, '#b5813a', 'dark')], ['giriş', buildAuthTheme(renk, '#b5813a')]]) {
        enAz(`${renk} ${ad} kenar`, t.lineUi, { kutu: t.surf, sayfa: t.bg2 }, 3);
        enAz(`${renk} ${ad} ipucu`, t.ink2, { kutu: t.surf }, 4.5);
        enAz(`${renk} ${ad} odak`, t.focus, { kutu: t.surf, sayfa: t.bg2 }, 3);
        enAz(`${renk} ${ad} şerit kenarı`, t.sideInk3, { serit: t.sideBg }, 3);
      }
    }
  });
  test('platform girişi (sabit renkler)', () => {
    const m = read('src/components/panel/auth-frame.module.css');
    const p = ` ${m.slice(m.lastIndexOf('--pn-bg: #'))}`;
    const kutu = { kutu: deger(p, '--pn-surf') };
    enAz('kenar', deger(p, '--pn-line-ui'), kutu, 3);
    enAz('ipucu', deger(p, '--pn-ink-2'), kutu, 4.5);
    enAz('odak', deger(p, '--pn-focus'), kutu, 3);
  });
  test('KARAYS konsolu', () => {
    const k = read('src/app/platform/konsol.css');
    const [a, w, b] = karisim(k, '--field-border');
    const zeminler = { kutu: deger(k, '--k-surf'), sayfa: deger(k, '--k-bg') };
    enAz('kenar', mixHex(deger(k, a), deger(k, b), w), zeminler, 3);
    enAz('ipucu', deger(k, '--k-ink-2'), { kutu: zeminler.kutu }, 4.5);
    enAz('odak', deger(k, '--k-brand-ink'), zeminler, 3);
  });
  test('karays.com iletişim formu', () => {
    const k = read('src/app/karay/karay.css');
    const [a, w, b] = karisim(k, '--ky-field');
    enAz('kenar', mixHex(deger(k, a), deger(k, b), w), { kutu: deger(k, '--ky-surf') }, 3);
    assert.equal(k.match(/1\.5px solid var\(--ky-field\)/g).length, 3, 'yazı kutusu, seçenek ve onay kutusu');
  });
});

test('FK-03 kutular bu belirteçleri kullanır: ipucu saydam değil, odak 2 piksel çizgi', () => {
  const src = read('src/components/ui/form-controls.tsx');
  const base = src.match(/const fieldBase =\s*'([^']+)'/)[1].split(' ');
  for (const c of ['border-field', 'focus:outline-2', 'focus:outline-primary-ink', 'focus:border-primary-ink']) assert.ok(base.includes(c), c);
  for (const c of base) assert.doesNotMatch(c, /^placeholder:|outline-none$|^border-border/, c);
  assert.match(globals, /::placeholder \{\s*color: var\(--muted-foreground\);\s*opacity: 1;/);
});
