/**
 * D "Gün Işığı" token sistemi (UI-03): karay.css'te anlamsal jetonlar tanımlı ve kullanılan her var(--ky-*) çözülür; ham renk yalnızca
 * jeton bloğunda; globals.css'e yalnızca YENİ adlar eklendi (mevcut admin/platform/kiracı değerleri değişmedi); yüzey izolasyonu.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const karay = strip(read('src/app/karay/karay.css'));
const globals = strip(read('src/app/globals.css'));
const tokenBlock = karay.slice(karay.indexOf('.karay-site {'), karay.indexOf('color-scheme: light;'));
const defined = new Set([...tokenBlock.matchAll(/(--ky-[\w-]+):/g)].map((m) => m[1]));

describe('karay.css jetonları', () => {
  test('D anlamsal adları tanımlı', () => {
    for (const t of ['bg', 'bg-2', 'bg-3', 'surf', 'surf-2', 'ink', 'ink-2', 'ink-3', 'line', 'line-2', 'brand', 'brand-hover', 'brand-2', 'brand-ink', 'brand-soft', 'on-brand', 'draw', 'live', 'live-soft', 'live-dot', 'sun', 'sun-soft', 'sun-ink', 'danger', 'danger-soft', 'focus', 'sky-top', 'shadow-1', 'shadow-2', 'glass', 'font-display', 'font-body', 'font-mono', 'fs-hero', 'fs-h2', 'fs-h3', 'fs-lead', 'fs-small', 'fs-mono', 'track-display', 'track-h2', 'lh-display', 'wrap', 'gutter', 'sec-y', 'cut', 'r-btn', 'r-sm', 'dur-1', 'dur-2', 'dur-3', 'dur-4', 'ease-out', 'ease-spring', 'ease-io']) {
      assert.ok(defined.has(`--ky-${t}`), `--ky-${t}`);
    }
  });
  test('değerler APEX + SIGNATURE paletiyle aynı (marka mavisi, lacivert navy-900, başarı, amber; kesik köşe yok)', () => {
    const v = (n) => tokenBlock.match(new RegExp(`${n}:\\s*([^;]+);`))?.[1].trim();
    assert.equal(v('--ky-raw-blue'), '#004cfa');
    assert.equal(v('--ky-raw-blue-d'), '#003cc7');
    assert.equal(v('--ky-raw-navy'), '#14213d');
    assert.equal(v('--ky-raw-navy-800'), '#1b2c4b');
    assert.equal(v('--ky-raw-mint-700'), '#0f7a5a');
    assert.equal(v('--ky-raw-sun-500'), '#e9a23b');
    assert.equal(v('--ky-raw-line'), '#dce2eb');
    assert.equal(v('--ky-cut'), '0px');
    assert.equal(v('--ky-dur-1'), '140ms');
    assert.equal(v('--ky-dur-4'), '1100ms');
  });
  test('kaldırılan koyu sahne gölgesi (--ky-shadow-3) yok', () => assert.doesNotMatch(karay, /--ky-shadow-3/));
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
