/**
 * KARAYS sayfası tasarım şeridi (src/components/karay/design-gallery.tsx) — 24.11.2026.
 * Sayfa katman kuralı gereği Site Factory kataloğunu içe aktaramaz; şeritteki aile kimlikleri ve adları
 * katalogla birebir aynı kalmalı, her ailenin görüntüsü depoda bulunmalı.
 * Çalıştırma: npm run test:unit
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { KARAY_TANITIM } from '@/i18n/tr/karay/tanitim';
import { TASARIM } from '@/i18n/tr/taksonomi/tasarim';
import { DESIGN_FAMILIES } from '@/site-factory/families';

const src = readFileSync(new URL('../../src/components/karay/design-gallery.tsx', import.meta.url), 'utf8');
// Ad ve kısa tanım sözlükten; bileşen onları çizer
const rows = [...src.matchAll(/\{ id: '([a-z-]+)', shot: (\w+) \}/g)].map((m) => ({ id: m[1], name: TASARIM.tr[`aile.${m[1]}.ad`], text: KARAY_TANITIM.tr[`aile.${m[1]}`], shot: m[2] }));

test('KG-01 şerit katalogdaki tüm aileleri aynı sırayla ve aynı adla gösterir', () => {
  assert.deepEqual(
    rows.map((r) => [r.id, r.name]),
    DESIGN_FAMILIES.map((f) => [f.id, f.name]),
  );
  for (const r of rows) assert.ok(r.text, r.id);
  assert.match(src, /<b>\{tTasarim\(`aile\.\$\{f\.id\}\.ad`\)\}<\/b>\s*<span>\{t\(`aile\.\$\{f\.id\}`\)\}<\/span>/);
});

test('KG-02 her ailenin görüntüsü statik olarak içe aktarılır ve depoda küçük bir dosyadır', () => {
  for (const r of rows) {
    assert.match(src, new RegExp(`import ${r.shot} from '@/app/karay/_images/aileler/${r.id}\\.webp';`));
    const file = new URL(`../../src/app/karay/_images/aileler/${r.id}.webp`, import.meta.url);
    assert.ok(existsSync(file), r.id);
    assert.ok(statSync(file).size < 120_000, `${r.id} görüntüsü 120 KB altında olmalı`);
  }
});

test('KG-03 ızgara: kayan şerit ve kopya sıra yok; her görselin alternatif metni var; telefonda kaydırma kapsayıcının içinde', () => {
  // 17.12.2026 (APEX + SIGNATURE): sonsuz kayan şerit yerine durağan ızgara (telefonda yatay kaydırılan tek sıra)
  assert.doesNotMatch(src, /ky-copy|ky-track|MarqueePause|GalleryControls/);
  assert.match(src, /alt=\{t\('aileGorselAdi', \{ ad: tTasarim\(`aile\.\$\{f\.id\}\.ad`\) \}\)\}/);
  assert.match(KARAY_TANITIM.tr.aileGorselAdi, /^\{ad\} tasarım ailesiyle/);
  // D-5 (PR #85): sekme durağı yalnız gerçekten kaydırılabilirken (ScrollFocus); masaüstünde işlevsiz durak yok
  assert.match(src, /role="region" aria-label=\{t\('ailelerAdi'\)\}>\s*<ScrollFocus \/>/);
  assert.doesNotMatch(src, /tabIndex=\{0\}/);
  const css = readFileSync(new URL('../../src/app/karay/karay.css', import.meta.url), 'utf8');
  assert.match(css, /\.ky-fam \{[^}]*overflow-x: auto;/);
  assert.doesNotMatch(css, /\binfinite\b/);
});
