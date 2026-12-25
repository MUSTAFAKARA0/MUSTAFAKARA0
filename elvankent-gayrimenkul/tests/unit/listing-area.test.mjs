/**
 * İlanda brüt ve net alan: fiyatlı konutta eksikse alanların yanında not çıkar. Yayından önceki tek liste: listing-extras.test.mjs (LE-03).
 * Ekran davranışı: tests/e2e/listing-details.spec.ts
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { areaParts, missingAreas, missingAreaText } from '@/modules/properties/area';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const files = (dir) => readdirSync(new URL(`../../${dir}`, import.meta.url), { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => `${dir}/${f}`);
const P = (x) => ({ category: 'konut', price: 1_000_000, grossM2: 120, netM2: 100, ...x });

describe('ilan alan bilgisi', () => {
  test('LA-01 eksik alan yalnız fiyatı görünen konutta sayılır', () => {
    assert.deepEqual(missingAreas(P()), []);
    assert.deepEqual(missingAreas(P({ netM2: null })), ['net alan']);
    assert.deepEqual(missingAreas(P({ grossM2: null })), ['brüt alan']);
    assert.deepEqual(missingAreas(P({ grossM2: null, netM2: null })), ['brüt alan', 'net alan']);
    for (const price of [null, 0]) assert.deepEqual(missingAreas(P({ price, grossM2: null, netM2: null })), [], `fiyat ${price}`);
    for (const category of ['arsa', 'ticari', 'diger']) assert.deepEqual(missingAreas(P({ category, grossM2: null, netM2: null })), [], category);
    assert.equal(missingAreaText(['net alan']), 'Net alan yazılmamış.');
    assert.equal(missingAreaText(['brüt alan', 'net alan']), 'Brüt alan ve net alan yazılmamış.');
  });

  test('LA-02 alan her yerde brüt / net diye adlandırılır; boş olan yazılmaz; arsada tek alan', () => {
    assert.deepEqual(areaParts(P()), ['120 m² brüt', '100 m² net']);
    assert.deepEqual(areaParts(P({ netM2: null })), ['120 m² brüt']);
    assert.deepEqual(areaParts(P({ grossM2: null })), ['100 m² net']);
    assert.deepEqual(areaParts(P({ grossM2: null, netM2: null })), []);
    assert.deepEqual(areaParts(P({ category: 'arsa', netM2: null })), ['120 m²']);
    // Etiketsiz tek alan yazan ilan metni kalmaz ("120 m²": brüt mü net mi belli değil)
    for (const f of [...files('src/components'), ...files('src/app/t')]) {
      const s = read(f);
      assert.doesNotMatch(s, /formatArea\(p\.netM2 \?\? p\.grossM2\)/, f);
      assert.doesNotMatch(s, /\[p\.roomsLabel, formatArea\(p\.grossM2\)\]/, f);
    }
  });

  test('LA-03 yayına götüren her yol uyarıyı sorar', () => {
    const editor = read('src/components/admin/editor/property-editor.tsx');
    assert.match(editor, /if \(\(status === 'published' \|\| status === 'pending'\) && missing\.length\) \{\s*setMissingConfirm\(status\);\s*return;/);
    const callers = files('src').filter((f) => /setPropertyStatus\(/.test(read(f)) && !f.endsWith('actions/admin-properties.ts'));
    assert.deepEqual(callers, ['src/components/admin/editor/property-editor.tsx'], 'yeni durum çağrısı uyarıyı da sormalı');
    const action = read('src/app/actions/admin-properties.ts').split('export async function bulkPropertyAction(')[1];
    assert.ok(action.indexOf('missingInfo: warnings') > 0 && action.indexOf('missingInfo: warnings') < action.indexOf("rpc('bulk_property_action'"), 'toplu yayın: uyarı işlemden önce');
    assert.match(action, /act === 'publish' \|\| act === 'restore'/);
  });
});
