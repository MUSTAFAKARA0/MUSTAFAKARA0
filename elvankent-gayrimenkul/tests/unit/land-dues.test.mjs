// KT-15: arsa ilanında aidat alanı gösterilmez (önceden girilmiş değer varsa temizlenebilsin diye görünür kalır)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('LD-01 aidat alanı arsada gizlenir, mevcut değer varsa görünür', () => {
  const src = readFileSync(new URL('../../src/components/admin/editor/steps-main.tsx', import.meta.url), 'utf8');
  assert.match(src, /const isLand = taxonomy\.propertyTypes\.find\(\(t\) => t\.id === values\.property_type_id\)\?\.category === 'arsa';/);
  assert.match(src, /const showDues = !isLand \|\| values\.dues != null;/);
  assert.match(src, /\{showDues && <NumberField label="Aidat \(aylık\)" name="dues"/);
});
