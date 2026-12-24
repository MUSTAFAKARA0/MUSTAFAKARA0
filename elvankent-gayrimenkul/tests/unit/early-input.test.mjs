/**
 * Sayfa etkinleşmeden yazılanların forma aktarılması (src/lib/early-input.ts). Davranış: tests/e2e/early-input.spec.ts.
 * Burada betiğin bütün yüzeylerde ve içerikten önce yüklendiği, sözdiziminin geçerli olduğu ve satır içi betiği
 * kapatabilecek dizi içermediği denetlenir. Çalıştırma: npm run test:unit
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EARLY_INPUT_SCRIPT } from '@/lib/early-input';

test('ERY-01 betik geçerli, küçük ve satır içi yazılabilir', () => {
  assert.doesNotThrow(() => new Function(EARLY_INPUT_SCRIPT));
  assert.doesNotMatch(EARLY_INPUT_SCRIPT, /<\/script|<!--/i);
  assert.ok(Buffer.byteLength(EARLY_INPUT_SCRIPT) < 5 * 1024);
  assert.doesNotMatch(EARLY_INPUT_SCRIPT, /fetch\(|localStorage|sessionStorage|document\.cookie/);
});

test('ERY-02 ortak kök belge betiği bütün yüzeylerde içerikten önce yazar', () => {
  const root = readFileSync(new URL('../../src/components/common/root-document.tsx', import.meta.url), 'utf8');
  const at = root.indexOf('__html: EARLY_INPUT_SCRIPT');
  assert.ok(at > 0 && at < root.indexOf('{children}\n'));
  for (const p of ['admin', 'platform', 't', 'karay', 'site-onizleme']) assert.match(readFileSync(new URL(`../../src/app/${p}/layout.tsx`, import.meta.url), 'utf8'), /<RootDocument/, p);
});
