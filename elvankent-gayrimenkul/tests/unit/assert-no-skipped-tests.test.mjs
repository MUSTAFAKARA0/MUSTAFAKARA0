/**
 * G-SEC-03 · CI'da birim + güvenlik testleri sessizce atlanamaz (scripts/assert-no-skipped-tests.mjs).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSummaries, checkSummaries } from '../../scripts/assert-no-skipped-tests.mjs';

const block = (tests, { pass = tests, fail = 0, skipped = 0, todo = 0, cancelled = 0 } = {}) =>
  [`# tests ${tests}`, '# suites 3', `# pass ${pass}`, `# fail ${fail}`, `# cancelled ${cancelled}`, `# skipped ${skipped}`, `# todo ${todo}`, '# duration_ms 12.5'].join('\n');

describe('Atlanan test kapısı (G-SEC-03)', () => {
  test('ANS-01 iki temiz özet (birim + güvenlik) yeşil', () => {
    const s = parseSummaries(`ok 1 - a\n${block(2281)}\n...\nok 1 - b\n${block(631)}\n`);
    assert.equal(s.length, 2);
    assert.deepEqual(checkSummaries(s), []);
  });
  test('ANS-02 CI zaman damgalı satırlar da okunur', () => {
    const s = parseSummaries(block(631).split('\n').map((l) => `2026-12-20T15:14:44.4255112Z ${l}`).join('\n'));
    assert.equal(s[0].tests, 631);
    assert.equal(s[0].skipped, 0);
  });
  test('ANS-03 atlanan, todo, başarısız ve iptal edilen test kırmızı', () => {
    for (const opt of [{ skipped: 37, pass: 594 }, { todo: 1, pass: 630 }, { fail: 1, pass: 630 }, { cancelled: 2, pass: 629 }]) {
      assert.equal(checkSummaries(parseSummaries(`${block(2281)}\n${block(631, opt)}`)).length, 1, JSON.stringify(opt));
    }
  });
  test('ANS-04 özet eksikse ya da hiç test koşmadıysa kırmızı', () => {
    assert.match(checkSummaries(parseSummaries(block(2281))).join(), /en az 2/);
    assert.match(checkSummaries(parseSummaries(`${block(2281)}\n${block(0, { pass: 0 })}`)).join(), /hiç test koşmadı/);
    assert.match(checkSummaries([]).join(), /en az 2/);
  });
  test('ANS-05 CI iş akışı birim + güvenlik adımında kapıyı çalıştırır', () => {
    const wf = readFileSync(new URL('../../../.github/workflows/elvankent-ci.yml', import.meta.url), 'utf8');
    const step = /- name: Birim \+ güvenlik testleri[^\n]*\n\s+if: \$\{\{ matrix\.part == 1 \}\}\n\s+run: ([^\n]+)/.exec(wf);
    assert.ok(step, 'adım bulunamadı');
    assert.match(step[1], /^npm test /);
    assert.match(step[1], /node scripts\/assert-no-skipped-tests\.mjs/);
  });
});
