/**
 * Test kurumu öneki yardımcısı (tests/support/org-prefix.mjs): CI #317 kök nedeninin (rastgele 3 harfli önek, 23505
 * organizations_reference_prefix_key) kalıcı çözümü. Biçim, süreç içi tekillik, veritabanında dolu adayın atlanması ve
 * testlerde rastgele önek üretecinin kalmadığı burada sözleşme olarak tutulur.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { freePrefix, prefixCandidate } from '../support/org-prefix.mjs';

/** organizations.reference_prefix kısıtı: M/20260926000002_v2_tenancy.sql */
const CHECK = /^[A-Z]{2,5}$/;

/** Sahte service istemcisi: `taken` kümesindeki önekler dolu döner */
function fakeService(taken, calls = []) {
  return {
    from(table) {
      assert.equal(table, 'organizations');
      return {
        select: () => ({
          eq: (col, value) => {
            assert.equal(col, 'reference_prefix');
            calls.push(value);
            return { limit: async () => ({ data: taken.has(value) ? [{ id: 'x' }] : [], error: null }) };
          },
        }),
      };
    },
  };
}

describe('prefixCandidate', () => {
  test('biçim veritabanı kısıtına uyar ve ilk harf korunur', () => {
    for (const first of ['A', 'R', 'Z']) {
      const p = prefixCandidate(first);
      assert.match(p, CHECK);
      assert.equal(p.length, 5);
      assert.equal(p[0], first);
    }
  });
  test('aynı süreçte 20.000 aday arasında tekrar yok (eski 3 harfli üreteçte ~%0,6/koşu çakışma)', () => {
    const seen = new Set();
    for (let i = 0; i < 20000; i++) {
      const p = prefixCandidate('I');
      assert.ok(!seen.has(p), `tekrar: ${p}`);
      seen.add(p);
    }
  });
  test('geçersiz ilk harf reddedilir', () => {
    assert.throws(() => prefixCandidate('ab'));
    assert.throws(() => prefixCandidate('1'));
    assert.throws(() => prefixCandidate('ç'));
  });
});

describe('freePrefix', () => {
  test('veritabanında dolu aday atlanır, boş aday döner', async () => {
    const calls = [];
    const taken = new Set();
    // İlk iki aday dolu sayılsın: sahte istemci ilk 2 çağrıda "dolu" der
    const svc = {
      from: () => ({
        select: () => ({
          eq: (_c, v) => {
            calls.push(v);
            return { limit: async () => ({ data: calls.length <= 2 ? [{ id: 'x' }] : [], error: null }) };
          },
        }),
      }),
    };
    const p = await freePrefix(svc, 'Q');
    assert.equal(calls.length, 3);
    assert.equal(p, calls[2]);
    assert.ok(!taken.has(p));
    assert.match(p, CHECK);
  });
  test('kontrol hatası yutulmaz', async () => {
    const svc = { from: () => ({ select: () => ({ eq: () => ({ limit: async () => ({ data: null, error: { message: 'bağlantı yok' } }) }) }) }) };
    await assert.rejects(() => freePrefix(svc, 'Q'), /önek kontrolü başarısız: bağlantı yok/);
  });
  test('her aday doluysa sınırlı denemeden sonra açık hata verir (sonsuz döngü yok)', async () => {
    const svc = { from: () => ({ select: () => ({ eq: () => ({ limit: async () => ({ data: [{ id: 'x' }], error: null }) }) }) }) };
    await assert.rejects(() => freePrefix(svc, 'Q'), /boş önek bulunamadı/);
  });
  test('fakeService ile gerçek tablo/sütun adı kullanılır', async () => {
    const calls = [];
    const p = await freePrefix(fakeService(new Set(), calls), 'T');
    assert.deepEqual(calls, [p]);
  });
});

describe('testlerde rastgele önek üreteci kalmadı (kök neden geri gelmesin)', () => {
  const dirs = ['tests/security', 'tests/e2e'];
  const files = dirs.flatMap((d) => readdirSync(new URL(`../../${d}/`, import.meta.url)).filter((f) => /\.(mjs|ts)$/.test(f)).map((f) => [`${d}/${f}`, readFileSync(new URL(`../../${d}/${f}`, import.meta.url), 'utf8')]));
  test('dosyalar bulundu', () => assert.ok(files.length > 40, `${files.length}`));
  test('reference_prefix / p_prefix yalnız freePrefix ile ya da sabit (kasıtlı çakışma) değerle verilir', () => {
    for (const [name, src] of files) {
      for (const m of src.matchAll(/(reference_prefix|p_prefix):\s*([^,}\n]+)/g)) {
        const v = m[2].trim();
        assert.ok(/^await freePrefix\(/.test(v) || /^'[A-Z]{2,5}'$/.test(v), `${name}: ${m[0]}`);
      }
    }
  });
  test('"İlan no öneki" alanı yalnız freePrefix ile üretilmiş değerle doldurulur', () => {
    for (const [name, src] of files) {
      for (const m of src.matchAll(/getByLabel\('İlan no öneki'\)\.fill\(([^)]*\)?)\)/g)) {
        assert.match(m[1], /^await freePrefix\(|^(PREFIX|FAIL_PREFIX)$/, `${name}: ${m[0]}`);
      }
    }
  });
});
