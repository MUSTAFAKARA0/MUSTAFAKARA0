/**
 * PR-5 (UI-06/07) ofis genel siteleri için ortak dokunuşlar: erişilebilirlik, hareket, dokunmatik hedef,
 * odak halkası ve marka ayrımı. Kaynak düzeyinde kuralları sabitler (golden dosyalarına dokunmaz).
 * Çalıştırma: npm run test:unit
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ARAMA } from '@/i18n/tr/site/arama';
import { LISTE } from '@/i18n/tr/site/liste';

const root = new URL('../../', import.meta.url).pathname;
const read = (p) => readFileSync(join(root, p), 'utf8');

test('OS-01 KVKK onay kutusu hata metnine aria-describedby ile bağlıdır', () => {
  const s = read('src/components/forms/lead-form.tsx');
  assert.match(s, /id=\{fid\('kvkk'\)\}\s+name="kvkk"/);
  assert.match(s, /aria-describedby=\{described\('kvkk'\)\}/);
  assert.match(s, /<p id=\{`\$\{fid\('kvkk'\)\}-error`\} role="alert"/);
  // described(), hata kimliğiyle aynı biçimi üretir
  assert.match(s, /\(err\[name\] \? `\$\{fid\(name\)\}-error` : undefined\)/);
});

test('OS-02 sayfalama: 44 px hedef, Önceki/Sonraki sayfa erişilebilir adı (mobilde metin gizli olsa da)', () => {
  const s = read('src/components/common/pagination.tsx');
  assert.match(s, /h-11 min-w-11/);
  assert.equal((s.match(/aria-label=\{t\('oncekiSayfa'\)\}/g) ?? []).length, 2, 'bağlantı + devre dışı hali');
  assert.equal((s.match(/aria-label=\{t\('sonrakiSayfa'\)\}/g) ?? []).length, 2);
  assert.deepEqual([LISTE.tr.oncekiSayfa, LISTE.tr.sonrakiSayfa, LISTE.tr.sayfaNo], ['Önceki sayfa', 'Sonraki sayfa', 'Sayfa {no}']);
  assert.match(s, /aria-disabled="true"/);
  assert.match(s, /aria-label=\{t\('sayfaNo', \{ no: p \}\)\}/);
});

test('OS-05 öncelikli yükleme yalnız ilk görünür görsellerde (liste 2, galeri 1)', () => {
  assert.match(read('src/components/site/site-listing.tsx'), /priorityCount=\{2\}/);
  assert.match(read('src/components/property/property-grid.tsx'), /priorityCount = 0/);
  const g = read('src/components/gallery/property-gallery.tsx');
  assert.equal((g.match(/i === 0 \? 'eager' : 'lazy'/g) ?? []).length, 2);
});

test('OS-07 boş durum başlık düzeyi ayarlanabilir; sonuç bölümünde h3, tek başına sayfada h1; "yakında" vaadi yok', () => {
  assert.match(read('src/components/common/empty-state.tsx'), /headingLevel = 2/);
  assert.match(read('src/components/common/empty-state-variants.tsx'), /headingLevel = 2/);
  assert.match(read('src/components/site/site-listing.tsx'), /<ContextEmptyState\s+headingLevel=\{3\}/);
  assert.match(read('src/components/presentation/presentation-view.tsx'), /<EmptyState\s+headingLevel={1}/);
  for (const f of ['src/app/t/[tenant]/blog/page.tsx', 'src/app/t/[tenant]/bolgeler/page.tsx']) assert.doesNotMatch(read(f), /yakında burada/);
  assert.match(read('src/app/t/[tenant]/error.tsx'), /role="alert"/);
});

test('OS-08 bileşen içi hareket: büyüyen görseller, oklar ve döner ikonlar motion-reduce ile durur', () => {
  for (const f of [
    'src/components/property/property-card.tsx',
    'src/components/property/featured-property-card.tsx',
    'src/components/gallery/property-gallery.tsx',
    'src/components/patterns/listing/gallery-wide.tsx',
    'src/components/patterns/gallery/grid.tsx',
  ])
    assert.match(read(f), /motion-reduce:group-hover:scale-100/, f);
  assert.match(read('src/components/ui/button.tsx'), /animate-spin motion-reduce:animate-none/);
  assert.match(read('src/components/common/link-pending.tsx'), /animate-spin motion-reduce:animate-none/);
  assert.match(read('src/components/ui/progress.tsx'), /animate-pulse motion-reduce:animate-none/);
  assert.match(read('src/components/gallery/lightbox.tsx'), /motion-reduce:transition-none/);
});

test('OS-06 filtreler: sonuç sayısı canlı bölge, fiyat aralığı grup', () => {
  assert.match(read('src/components/site/site-listing.tsx'), /aria-live="polite" aria-atomic="true"/);
  assert.match(read('src/components/search/listing-toolbar.tsx'), /role="group" aria-label=\{t\('fiyatAraligiTl'\)\}/);
  assert.match(ARAMA.tr.fiyatAraligiTl, /^Fiyat aralığı/);
  assert.match(read('src/components/search/filters-panel.tsx'), /role="group" aria-labelledby=\{labelId\}/);
});

test('OS-04 lightbox: gizli slaytlar inert (aria-hidden değil), 44 px kontrol düğmeleri', () => {
  const s = read('src/components/gallery/lightbox.tsx');
  assert.match(s, /inert=\{i !== index\}/);
  assert.doesNotMatch(s, /aria-hidden=\{i !== index\}/);
  assert.match(s, /const iconButton = '[^']*\bp-3\b/);
});

test('OS-03 düğmeler dokunmatikte >= 44 px (pointer-coarse); bağlantı düğmesi satır içi kalır', () => {
  const s = read('src/components/ui/button-variants.ts');
  for (const size of ['xs', 'sm']) assert.match(s, new RegExp(`${size}: '[^']*pointer-coarse:h-11`));
  for (const size of ['icon', "'icon-sm'", "'icon-xs'"]) assert.match(s, new RegExp(`${size}: '[^']*pointer-coarse:size-11`));
  assert.match(s, /link: 'h-auto pointer-coarse:h-auto/);
  assert.match(read('src/components/search/listing-toolbar.tsx'), /pointer-coarse:h-11/);
});

test('OS-09 odak halkası çift katman: yüzey boşluğu + ön plan halkası (açık primary renklerde de görünür)', () => {
  const s = read('src/components/ui/button-variants.ts');
  assert.match(s, /focus-visible:shadow-\[0_0_0_4px_var\(--surface\),0_0_0_6px_var\(--foreground\)\]/);
  assert.match(s, /focus-visible:outline-ring/);
});

test('OS-10 ofis sitesi bileşenlerinde KARAY/KARAYS marka metni görünmez (yorumlar ve iç kimlikler hariç)', () => {
  const dirs = ['components/layout', 'components/site', 'components/home', 'components/property', 'components/forms', 'components/gallery', 'components/search', 'components/patterns', 'components/content'];
  const files = [];
  const walk = (d) => {
    for (const n of readdirSync(join(root, 'src', d))) {
      const p = join(d, n);
      if (statSync(join(root, 'src', p)).isDirectory()) walk(p);
      else if (/\.tsx?$/.test(n)) files.push(p);
    }
  };
  dirs.forEach(walk);
  const offenders = [];
  for (const f of files) {
    const code = read(`src/${f}`).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
    if (/\bKARAYS?\b/.test(code)) offenders.push(f);
  }
  assert.deepEqual(offenders, []);
});
