/**
 * Herkese açık uçların (ilan olayı, sunum) gövde ve istek sınırları.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFixedWindowLimiter } from '../../src/modules/monitoring/client-error-guard.ts';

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

describe('favori ve karşılaştırma okumaları', () => {
  const src = read('src/app/actions/public.ts');

  test('PE-03 sınır veritabanı okumasından önce uygulanır; olağan kullanım için geniştir', () => {
    for (const name of ['getPublicCards', 'getCompareDetails']) {
      const body = src.slice(src.indexOf(`export async function ${name}(`)).split('\n}\n')[0];
      const limit = body.indexOf('if (await readsLimited()) return { ok: false };');
      assert.ok(limit > 0 && limit < body.indexOf('getTenantFromRequest()'), name);
    }
    const max = Number(/const cardReads = createFixedWindowLimiter\(\{ max: (\d+), windowMs: 60_000/.exec(src)?.[1]);
    assert.ok(max >= 120 && max <= 600, String(max));
  });

  test('PE-04 sınır bellekte sayılır, veritabanına yük getirmez; sınıra dek hiçbir istek geri çevrilmez', () => {
    const limiter = createFixedWindowLimiter({ max: 240, windowMs: 60_000, maxKeys: 5000 });
    assert.ok(Array.from({ length: 240 }, () => limiter('ziyaretçi', 0)).every((x) => x === false));
    assert.equal(limiter('ziyaretçi', 0), true);
    assert.equal(limiter('başka ziyaretçi', 0), false);
    assert.equal(limiter('ziyaretçi', 60_001), false, 'yeni dakikada sayaç sıfırlanır');
  });
});
