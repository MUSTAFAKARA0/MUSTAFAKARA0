/** XE-01 · Çok öznitelikli, uzun boşluklu etiket doğrusal sürede okunur. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { xml } from '../../scripts/excel-oku.mjs';

test('XE-01 uzun etiketler birikince okuma süresi patlamaz, öznitelikler aynı okunur', () => {
  const etiket = `<x${' a=""'.repeat(6500)}${' '.repeat(32_000)}>`;
  const t = performance.now();
  let n = 0;
  for (const p of xml(etiket.repeat(40))) { assert.deepEqual(p.oz, { a: '' }); n++; }
  assert.equal(n, 40);
  assert.ok(performance.now() - t < 3000, `${Math.round(performance.now() - t)} ms`);
  assert.throws(() => [...xml('<x a="1" bozuk >')]);
});
