/**
 * P2-F: E2E üç parça bölümü (tests/e2e/parts.mjs) eksiksiz ve örtüşmesizdir; CI üç parçayı da zorunlu koşar.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PART2_FILES, PART3_FILES, partIgnore } from '../e2e/parts.mjs';

const dir = new URL('../e2e/', import.meta.url).pathname;
const specs = readdirSync(dir).filter((f) => f.endsWith('.spec.ts'));

describe('E2E parçaları', () => {
  const parts = ['1', '2', '3'];
  /** Dosyanın koştuğu parçalar */
  const inParts = (f) => parts.filter((p) => !partIgnore(p).some((re) => re.test(join(dir, f))));
  test('EP-01 her spec dosyası tam olarak bir parçadadır; hiçbir parça boş değildir', () => {
    assert.ok(specs.length > 40);
    for (const f of specs) assert.equal(inParts(f).length, 1, `${f}: ${inParts(f).join(', ') || 'hiçbir parça'}`);
    for (const p of parts) assert.ok(specs.some((f) => inParts(f)[0] === p), `parça ${p}`);
  });
  test('EP-02 listedeki her dosya var ve bir kez geçer (yazım hatası dosyayı parça 1e sessizce düşürmez)', () => {
    const listed = [...PART2_FILES, ...PART3_FILES];
    assert.equal(new Set(listed).size, listed.length);
    for (const f of listed) assert.ok(specs.includes(`${f}.spec.ts`), f);
    for (const f of PART2_FILES) assert.deepEqual(inParts(`${f}.spec.ts`), ['2'], f);
    for (const f of PART3_FILES) assert.deepEqual(inParts(`${f}.spec.ts`), ['3'], f);
  });
  test('EP-03 yalnız 1, 2, 3 ya da tanımsız kabul edilir', () => {
    // Açık değerler (varsayılan parametre CI'daki E2E_PART'ı okur; test ortam değişkeninden bağımsız olmalı)
    assert.deepEqual(partIgnore(''), []);
    for (const p of parts) assert.equal(partIgnore(p).length, 1);
    assert.throws(() => partIgnore('0'));
    assert.throws(() => partIgnore('4'));
  });
  test('EP-04 CI: database işi üç parçalı matris, ci-gate database sonucuna bağlı, push yalnız production dalında', () => {
    const wf = readFileSync(new URL('../../../.github/workflows/elvankent-ci.yml', import.meta.url), 'utf8');
    assert.match(wf, /matrix:\n\s+part: \[1, 2, 3\]/);
    assert.match(wf, /name: database \(\$\{\{ matrix\.part \}\}\/3\)/);
    assert.match(wf, /timeout-minutes: 55 /, 'parça sınırı uzamaz');
    assert.match(wf, /fail-fast: false/);
    assert.match(wf, /E2E_PART: \$\{\{ matrix\.part \}\}/);
    assert.match(wf, /needs: \[changes, quality, database, database-legacy-schema\]/);
    assert.match(wf, /push:\n\s+branches: \[claude\/elvankent-real-estate-platform-vxq9dj\]/);
    assert.match(wf, /Veritabanı tip dosyası[^\n]*\n\s+if: \$\{\{ matrix\.part == 3 \}\}/);
    // Birim + güvenlik testleri ve provalar atlanmaz, yalnız parçalara dağıtılır
    assert.match(wf, /Birim \+ güvenlik testleri[^\n]*\n\s+if: \$\{\{ matrix\.part == 1 \}\}\n\s+run: npm test/);
    assert.match(wf, /KI-24 sentetik[^\n]*\n\s+if: \$\{\{ matrix\.part == 2 \}\}/);
    assert.match(wf, /KI-23 canlı denetim[^\n]*\n(\s+#[^\n]*\n)*\s+if: \$\{\{ matrix\.part == 2 && needs\.changes\.outputs\.ops != 'false' \}\}/);
  });
});
