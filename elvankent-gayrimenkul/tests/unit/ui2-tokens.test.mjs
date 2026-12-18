/**
 * karays.com jeton sistemi (UI-03; 17.12.2026'dan beri APEX + SIGNATURE): karay.css'te anlamsal jetonlar tanımlı ve kullanılan her
 * var(--ky-*) çözülür; ham değerler ortak belirteçlerle (design-tokens.ts RAW) aynı; ham renk yalnızca jeton bloğunda; globals.css'e
 * yalnızca YENİ adlar eklendi (mevcut admin/platform/kiracı değerleri değişmedi); yüzey izolasyonu.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RAW } from '@/platform/branding/design-tokens';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const karay = strip(read('src/app/karay/karay.css'));
const globals = strip(read('src/app/globals.css'));
const tokenBlock = karay.slice(karay.indexOf('.karay-site {'), karay.indexOf('color-scheme: light;'));
const defined = new Set([...tokenBlock.matchAll(/(--ky-[\w-]+):/g)].map((m) => m[1]));

describe('karay.css jetonları', () => {
  test('anlamsal adlar tanımlı', () => {
    for (const t of ['bg', 'bg-2', 'bg-3', 'sunk', 'surf', 'ink', 'ink-2', 'ink-3', 'line', 'line-2', 'brand', 'brand-hover', 'brand-deep', 'brand-soft', 'brand-2', 'brand-ink', 'on-brand', 'on-brand-2', 'navy', 'navy-2', 'navy-3', 'on-navy', 'on-navy-2', 'on-navy-3', 'live', 'live-soft', 'warn', 'warn-soft', 'info', 'info-soft', 'danger', 'danger-soft', 'focus', 'shadow-1', 'shadow-2', 'shadow-3', 'font-display', 'font-body', 'font-mono', 'fs-hero', 'fs-h2', 'fs-lead', 'wrap', 'gutter', 'sec-y', 'r-xs', 'r-sm', 'r-md', 'r-lg', 'r-xl', 'dur-1', 'dur-2', 'dur-3', 'dur-4', 'ease-out', 'ease-spring', 'ease-io']) {
      assert.ok(defined.has(`--ky-${t}`), `--ky-${t}`);
    }
  });
  test('değerler ortak APEX belirteçleriyle aynı (marka mavisi, lacivert, nötrler, köşe ölçeği, süreler)', () => {
    const v = (n) => tokenBlock.match(new RegExp(`${n}:\\s*([^;]+);`))?.[1].trim();
    assert.equal(v('--ky-raw-blue'), RAW.blue600);
    assert.equal(v('--ky-raw-blue-700'), RAW.blue700);
    assert.equal(v('--ky-raw-blue-300'), RAW.blue300);
    assert.equal(v('--ky-raw-blue-50'), RAW.blue50);
    assert.equal(v('--ky-raw-navy'), RAW.navy900);
    assert.equal(v('--ky-raw-navy-2'), RAW.navy800);
    assert.equal(v('--ky-raw-navy-3'), RAW.navy700);
    assert.equal(v('--ky-raw-ink'), RAW.ink900);
    assert.equal(v('--ky-raw-ink-2'), RAW.ink700);
    assert.equal(v('--ky-raw-line'), RAW.line200);
    assert.equal(v('--ky-raw-line-2'), RAW.line300);
    assert.equal(v('--ky-raw-sunk'), RAW.sunk100);
    assert.equal(v('--ky-raw-canvas'), RAW.canvas50);
    assert.deepEqual(['xs', 'sm', 'md', 'lg', 'xl'].map((k) => v(`--ky-r-${k}`)), ['6px', '10px', '14px', '18px', '24px']);
    assert.equal(v('--ky-dur-1'), '140ms');
    assert.equal(v('--ky-dur-4'), '1100ms');
  });
  // 17.12.2026: --ky-shadow-3 APEX'te yeniden tanımlı (açık zeminde yükseltme gölgesi, --ks-shadow-pop karşılığı); eski "Vitrin"
  // ışık/doku jetonları kalktı
  test('eski Vitrin ışık ve doku jetonları (--ky-glow-*, --ky-tint-*, --ky-grad-brand) yok', () => assert.doesNotMatch(karay, /--ky-(glow|tint)-|--ky-grad-brand/));
  test('kullanılan her var(--ky-*) tanımlı (satır içi değerler hariç)', () => {
    const INLINE = new Set(['--ky-i', '--ky-c', '--ky-count']);
    const used = new Set([...karay.matchAll(/var\((--ky-[\w-]+)/g)].map((m) => m[1]));
    const missing = [...used].filter((n) => !defined.has(n) && !INLINE.has(n));
    assert.deepEqual(missing, []);
  });
  test('ham renk (#hex) yalnızca jeton bloğunda', () => {
    const rest = karay.replace(tokenBlock, '');
    assert.doesNotMatch(rest, /#[0-9a-fA-F]{3,8}(?![0-9a-zA-Z-])/);
    assert.doesNotMatch(rest, /rgba?\(\s*\d/, 'rgb() ham renk');
  });
  test('jetonlar yalnızca .karay-site kökünde (global :root kirlenmez)', () => {
    assert.doesNotMatch(karay, /(^|\n)\s*:root\s*\{/);
    assert.match(karay, /\.karay-site \{\s*\/\*|\.karay-site \{\n/);
  });
});

describe('globals.css (ortak): yalnızca yeni adlar eklendi', () => {
  const root = globals.slice(globals.indexOf(':root'), globals.indexOf('@theme'));
  test('hareket süreleri/eğrileri ve parsel kesiği tanımlı', () => {
    for (const [n, v] of [['--dur-1', '140ms'], ['--dur-2', '260ms'], ['--dur-3', '520ms'], ['--dur-4', '1100ms'], ['--cut', '12px']]) assert.match(root, new RegExp(`${n}:\\s*${v};`), n);
    for (const n of ['--ease-out', '--ease-spring', '--ease-io']) assert.match(root, new RegExp(`${n}:\\s*cubic-bezier`), n);
  });
  test('mevcut admin/platform/kiracı değerleri değişmedi (PR-1: görsel regresyon yok; renk eşlemesi PR-3)', () => {
    for (const [n, v] of [['--primary', '#0e4d45'], ['--accent', '#b5813a'], ['--background', '#fbfaf8'], ['--surface', '#ffffff'], ['--foreground', '#141a18'], ['--border', '#e6e2da'], ['--success', '#1b7549'], ['--danger', '#b42318'], ['--sidebar-bg', '#efeee9']]) {
      assert.match(root, new RegExp(`${n}:\\s*${v};`), n);
    }
  });
  test('yeni bloğa ham renk eklenmedi', () => {
    const added = root.slice(root.indexOf('--dur-1'));
    assert.doesNotMatch(added, /#[0-9a-fA-F]{3,8}/);
  });
});

describe('KARAY sayfası paylaşılan token teması', () => {
  const theme = read('src/platform/branding/karay-theme.ts');
  test('seçici yalnızca .karay-site kökünde etkindir (platform/panel/kiracı etkilenmez)', () => {
    assert.match(theme, /KARAY_SCOPE = '\.karay-site,:root:has\(\.karay-site\)'/);
  });
  test('platform markası (PLATFORM_BRAND) bu PR\'da değişmedi: platform konsolu görünümü aynı', () => {
    const brand = read('src/platform/branding/platform-brand.ts');
    assert.match(brand, /primaryColor: '#0b1b3a'/);
    assert.match(brand, /headerBackground: '#0b1b3a'/);
    assert.match(brand, /pageBackground: '#f4f7fb'/);
    assert.match(read('src/platform/branding/platform-font.ts'), /fonts\/poppins/);
  });
});
