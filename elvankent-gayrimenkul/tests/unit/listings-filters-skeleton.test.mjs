// İlan listesi süzgeç iskeleti: Suspense yer tutucusu gerçek süzgeç paneliyle aynı düzen sınıflarını taşır
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('LFS-01 /admin/ilanlar yer tutucusu iskelettir (44 px\'lik boş kutu değil) ve süzgeç durumunu alır', () => {
  const page = read('src/app/admin/(panel)/ilanlar/page.tsx');
  assert.match(page, /<Suspense fallback=\{<ListingsFiltersSkeleton active=\{filtersActive\} \/>\}>/);
  assert.doesNotMatch(page, /fallback=\{<div className="h-11" \/>\}/);
});

test('LFS-02 iskelet, süzgeç panelinin kapsayıcı, ızgara ve alan genişliği sınıflarını birebir kullanır', () => {
  const src = read('src/components/admin/listings/listings-filters.tsx');
  const [filters, skeleton] = src.split('export function ListingsFiltersSkeleton');
  assert.ok(skeleton, 'iskelet bileşeni yok');
  for (const cls of [
    'flex flex-col gap-3 2xl:flex-row 2xl:items-center',
    'relative flex-1 md:max-w-md 2xl:max-w-sm',
    'grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center',
    'col-span-2 flex items-center gap-2',
  ]) {
    assert.ok(filters.includes(cls), `süzgeçte yok: ${cls}`);
    assert.ok(skeleton.includes(cls), `iskelette yok: ${cls}`);
  }
  // Alan sayıları ve genişlikleri: 2 × sm:w-40, 2 × sm:w-52, 2 × sm:w-28; hepsi h-11
  const count = (s, re) => (s.match(re) ?? []).length;
  assert.equal(count(filters, /sm:w-40/g), 2);
  assert.equal(count(skeleton, /sm:w-40/g), 2);
  assert.equal(count(filters, /sm:w-52/g), 2);
  assert.equal(count(skeleton, /sm:w-52/g), 2);
  assert.equal(count(filters, /sm:w-28/g), 2);
  assert.equal(count(skeleton, /sm:w-28/g), 2);
  assert.match(skeleton, /const box = 'h-11 w-full rounded-xl border border-border bg-surface';/);
  // Süzgeç etkinse "Filtreleri temizle" satırının yeri de tutulur
  assert.match(skeleton, /\{active && \(\n\s+<Button variant="ghost" size="sm" className="invisible col-span-2 sm:col-span-1"/);
});
