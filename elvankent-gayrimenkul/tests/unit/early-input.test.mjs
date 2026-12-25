/**
 * Sayfa etkinleşmeden yazılanların forma aktarılması (src/lib/early-input.ts). Davranış: tests/e2e/early-input.spec.ts.
 * Burada betiğin bütün yüzeylerde ve içerikten önce yüklendiği, sözdiziminin geçerli olduğu ve satır içi betiği
 * kapatabilecek dizi içermediği denetlenir. Çalıştırma: npm run test:unit
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { EARLY_INPUT_SCRIPT } from '@/lib/early-input';

const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}${e.name}/`) : /\.tsx$/.test(e.name) ? [`${dir}${e.name}`] : []));
const HTML = ['app/global-error.tsx', 'app/global-not-found.tsx', 'components/common/root-document-lite.tsx', 'components/common/root-document.tsx'];

test('ERY-01 betik geçerli, küçük ve satır içi yazılabilir', () => {
  assert.doesNotThrow(() => new Function(EARLY_INPUT_SCRIPT));
  assert.doesNotMatch(EARLY_INPUT_SCRIPT, /<\/script|<!--/i);
  assert.ok(Buffer.byteLength(EARLY_INPUT_SCRIPT) < 6 * 1024);
  // Açıklama ve girinti sayfaya gitmez
  assert.doesNotMatch(EARLY_INPUT_SCRIPT, /^\s*\/\/|^\s+/m);
  // Boşluk kısaltması metinlere dokunmasın: kaynaktaki betikte boşluk içeren tırnaklı metin ya da desen yok
  const source = readFileSync(new URL('../../src/lib/early-input.ts', import.meta.url), 'utf8').split('EARLY_INPUT_SCRIPT = `')[1].split('`')[0];
  const code = source.replace(/^\s*\/\/.*$/gm, '');
  assert.deepEqual((code.match(/'[^'\n]*'/g) ?? []).filter((t) => /\s/.test(t)), []);
  assert.doesNotMatch(EARLY_INPUT_SCRIPT, /fetch\(|localStorage|sessionStorage|document\.cookie/);
});

test('ERY-02 iki kök belge de betiği içerikten önce yazar; bütün yüzeyler bu ikisinden birini kullanır', () => {
  const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), 'utf8');
  for (const p of ['root-document', 'root-document-lite']) {
    const root = read(`components/common/${p}.tsx`);
    const at = root.indexOf('__html: EARLY_INPUT_SCRIPT');
    assert.ok(at > 0 && at < root.indexOf('{children}\n'), p);
  }
  for (const p of ['admin', 'platform', 't', 'site-onizleme']) assert.match(read(`app/${p}/layout.tsx`), /<RootDocument\b/, p);
  assert.match(read('app/karay/layout.tsx'), /<RootDocumentLite\b/);
  // <html> yazan başka dosya yok: üçüncü bir kök belge eklenirse betik unutulmasın
  const html = walk(new URL('../../src/', import.meta.url).pathname).filter((f) => /<html\b/.test(readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')));
  assert.deepEqual(html.map((f) => f.split('/src/').pop()).sort(), HTML);
});
