/**
 * Herkese açık uçların (ilan olayı, sunum) gövde ve istek sınırları.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

describe('gövde sınırı', () => {
  test('PE-01 ilan olayı ve sunum ucu gövdeyi okurken sınırlar (tamamını belleğe almaz)', () => {
    for (const f of ['src/app/api/track/route.ts', 'src/app/api/sunum/route.ts']) {
      const src = read(f);
      assert.match(src, /await readBodyLimited\(request, \w+\)/, f);
      assert.doesNotMatch(src, /request\.(?:text|json|arrayBuffer)\(/, f);
    }
  });
});

describe('ilan olayı', () => {
  test('PE-02 istemci özetine göre sınır veritabanı sorgusundan önce uygulanır', () => {
    const src = read('src/app/api/track/route.ts');
    const limit = src.indexOf('limited(ipHash)');
    assert.ok(limit > 0);
    assert.ok(limit < src.indexOf(".from('properties')"));
    const max = Number(/max: (\d+), windowMs: 60_000/.exec(src)?.[1]);
    // Bir ziyaretçinin veritabanı sınırı 60'tır; ortak ofis / mobil bağlantı için daha geniş olmalı
    assert.ok(max >= 120 && max <= 600, String(max));
  });
});
