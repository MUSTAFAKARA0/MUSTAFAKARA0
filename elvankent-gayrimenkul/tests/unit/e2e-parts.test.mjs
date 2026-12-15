/**
 * P2-F: E2E iki parça bölümü (tests/e2e/parts.mjs) eksiksiz ve örtüşmesizdir; CI iki parçayı da zorunlu koşar.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PART2_FILES, PART2_RE, NOT_PART2_RE, partIgnore } from '../e2e/parts.mjs';

const dir = new URL('../e2e/', import.meta.url).pathname;
const specs = readdirSync(dir).filter((f) => f.endsWith('.spec.ts'));

describe('E2E parçaları', () => {
  test('EP-01 her spec dosyası tam olarak bir parçadadır', () => {
    assert.ok(specs.length > 40);
    for (const f of specs) {
      const p = join(dir, f);
      assert.notEqual(PART2_RE.test(p), NOT_PART2_RE.test(p), f);
    }
  });
  test('EP-02 parça 2 listesindeki her dosya var (yazım hatası dosyayı parça 1e sessizce düşürmez)', () => {
    for (const f of PART2_FILES) assert.ok(specs.includes(`${f}.spec.ts`), f);
  });
  test('EP-03 yalnız 1, 2 ya da tanımsız kabul edilir', () => {
    // Açık değerler (varsayılan parametre CI'daki E2E_PART'ı okur; test ortam değişkeninden bağımsız olmalı)
    assert.deepEqual(partIgnore(''), []);
    assert.equal(partIgnore('1').length, 1);
    assert.equal(partIgnore('2').length, 1);
    assert.throws(() => partIgnore('3'));
  });
  test('EP-04 CI: database işi iki parçalı matris, ci-gate database sonucuna bağlı, push yalnız production dalında', () => {
    const wf = readFileSync(new URL('../../../.github/workflows/elvankent-ci.yml', import.meta.url), 'utf8');
    assert.match(wf, /matrix:\n\s+part: \[1, 2\]/);
    assert.match(wf, /fail-fast: false/);
    assert.match(wf, /E2E_PART: \$\{\{ matrix\.part \}\}/);
    assert.match(wf, /needs: \[changes, quality, database, database-legacy-schema\]/);
    assert.match(wf, /push:\n\s+branches: \[claude\/elvankent-real-estate-platform-vxq9dj\]/);
    // Birim + güvenlik testleri ve provalar atlanmaz, yalnız parçalara dağıtılır
    assert.match(wf, /Birim \+ güvenlik testleri[^\n]*\n\s+if: \$\{\{ matrix\.part == 1 \}\}\n\s+run: npm test/);
    assert.match(wf, /KI-24 sentetik[^\n]*\n\s+if: \$\{\{ matrix\.part == 2 \}\}/);
    assert.match(wf, /KI-23 canlı denetim[^\n]*\n(\s+#[^\n]*\n)*\s+if: \$\{\{ matrix\.part == 2 && needs\.changes\.outputs\.ops != 'false' \}\}/);
  });
});
