/**
 * Türkçe arama deseni (src/lib/turkish-search.ts): İ/i, I/ı ve aksansız yazım; düzenli ifade enjeksiyonu yok.
 * Gerçek PostgREST + Postgres sonucu: tests/security/turkish-search.test.mjs. Çalıştırma: npm run test:unit
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { turkishMatch, turkishPattern } from '@/lib/turkish-search';

const hit = (term, text) => new RegExp(turkishPattern(term), 'iu').test(text);

describe('Türkçe arama deseni', () => {
  test('TRA-01 İ/i ve I/ı büyük-küçük harften bağımsız eşleşir', () => {
    for (const [q, name] of [
      ['ilknur', 'İlknur Çağlar'],
      ['İLKNUR', 'ilknur çağlar'],
      ['ışıl', 'Işıl Gür'],
      ['IŞIL', 'ışıl gür'],
      ['GENİŞ', 'Site içinde geniş daire'],
      ['yıldız', 'YILDIZ APT'],
    ]) assert.ok(hit(q, name), `${q} → ${name}`);
  });

  test('TRA-02 aksansız yazım Türkçe harfi bulur; ilgisiz ad bulunmaz', () => {
    for (const [q, name] of [['caglar', 'İlknur Çağlar'], ['sukru oz', 'Şükrü Öztürk'], ['kagit', 'Kâğıt']]) assert.ok(hit(q, name), `${q} → ${name}`);
    for (const [q, name] of [['ilknur', 'Aynur'], ['ali', 'Alp']]) assert.ok(!hit(q, name), `${q} ↛ ${name}`);
  });

  test('TRA-03 noktalama desen sayılmaz; or() sözdizimi bozulamaz', () => {
    assert.ok(hit('a.b', 'a.b'));
    assert.ok(!hit('a.b', 'axb'));
    assert.ok(hit('3+1', '3+1 daire'));
    assert.ok(!hit('3+1', '331'));
    for (const ch of '.*+?()|{}$^\\[]') assert.doesNotThrow(() => new RegExp(turkishPattern(`a${ch}b`), 'iu'), ch);
    assert.ok(!hit('a*', 'b'));
    assert.equal(turkishMatch('full_name', 'x",id.not.is.null,y."'), 'full_name.imatch."x [,][iıİI]d[.]n[oöOÖ]t[.][iıİI][sşSŞ][.]n[uüUÜ]ll[,]y[.] "');
  });

  test('TRA-04 müşteri adı, ilan başlığı ve görev başlığı aramalarında düz ilike kalmadı', () => {
    const dir = new URL('../../src/', import.meta.url);
    const files = readdirSync(dir, { recursive: true }).filter((f) => /\.tsx?$/.test(f));
    const bad = files.filter((f) => /(?:full_name|title|description)\.ilike|\.ilike\('(?:full_name|title)'/.test(readFileSync(new URL(f, dir), 'utf8')));
    // Blog yazısı başlığı (yalnız yazı listesi) bu düzeltmenin dışındadır
    assert.deepEqual(bad.map((f) => f.replaceAll('\\', '/')), ['modules/content/admin-queries.ts']);
  });
});
