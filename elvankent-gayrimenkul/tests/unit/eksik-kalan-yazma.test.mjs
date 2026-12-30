// İşlem yapıldı ama bir parçası yazılamadı: başarı iletisi yerine neyin eksik kaldığını söyleyen uyarı çıkar.
import { afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { postgrestFake, uuid } from '../support/postgrest-fake.mjs';
import { readListingParts, writeListingParts } from '../../src/modules/properties/duplicate.ts';
import { moveRedirect } from '../../src/modules/content/move-address.ts';
import { PartialSuccess, runAction } from '../../src/platform/actions.ts';

const ORG = uuid(1);
const FAIL = { status: 500, body: { code: 'XX000', message: 'gizli@example.test' } };
const PARTS = { featureIds: [3, 5], location: { address: 'Sokak 1', latitude: 40, longitude: 33, precision: 'exact' } };
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const original = console.error;
let logs;
beforeEach(() => {
  logs = [];
  console.error = (...a) => logs.push(a);
});
afterEach(() => {
  console.error = original;
});

describe('ilan kopyalama', () => {
  test('özellik ya da konum aktarılamazsa eksik olan adıyla bildirilir; ileti ve kişisel veri günlüğe yazılmaz', async () => {
    for (const [failing, want] of [['property_features', ['özellikler']], ['property_locations', ['konum']], ['*', ['özellikler', 'konum']], ['', []]]) {
      const { supabase, calls } = postgrestFake(({ table }) => (failing === '*' || table === failing ? FAIL : []));
      assert.deepEqual(await writeListingParts(supabase, ORG, uuid(9), PARTS), want);
      assert.deepEqual(calls.map((c) => [c.method, c.table]), [['POST', 'property_features'], ['POST', 'property_locations']], 'biri başarısızsa öteki yine yazılır');
    }
    assert.ok(!JSON.stringify(logs).includes('gizli@example.test'));
  });

  test('kaynak bilgiler okunamazsa hata: eksik kopya hiç oluşturulmaz', async () => {
    const { supabase } = postgrestFake(({ table }) => (table === 'property_locations' ? FAIL : [{ feature_id: 3 }]));
    await assert.rejects(readListingParts(supabase, uuid(8)), { code: 'XX000' });
    const action = read('src/app/actions/admin-properties.ts');
    assert.ok(action.indexOf('await readListingParts(') < action.indexOf("from('properties').insert(insert)"), 'okuma kayıttan önce');
  });
});

test('adres değişikliği: üç adımdan biri bile yazılamazsa yönlendirme eksik sayılır', async () => {
  for (const failing of ['DELETE', 'PATCH', 'POST']) {
    const { supabase, calls } = postgrestFake(({ method }) => (method === failing ? FAIL : []));
    assert.equal(await moveRedirect(supabase, ORG, '/blog/eski', '/blog/yeni'), false, failing);
    assert.equal(calls.length, 3, 'öteki adımlar yine denenir');
  }
  const { supabase, calls } = postgrestFake(() => []);
  assert.equal(await moveRedirect(supabase, ORG, '/blog/eski', '/blog/yeni'), true);
  assert.deepEqual(calls.map((c) => c.method), ['DELETE', 'PATCH', 'POST']);
});

test('eksik kalan işlem başarı iletisi taşımaz; ekranlar uyarıyı gösterir', async () => {
  assert.deepEqual(await runAction(async () => new PartialSuccess({ id: 'x' }, 'Konum aktarılamadı.'), 'İlan kopyalandı.'), { ok: true, data: { id: 'x' }, warning: 'Konum aktarılamadı.' });
  assert.deepEqual(await runAction(async () => ({ id: 'x' }), 'İlan kopyalandı.'), { ok: true, data: { id: 'x' }, message: 'İlan kopyalandı.' });
  for (const p of ['src/components/admin/listings/listings-table.tsx', 'src/components/admin/content/post-editor.tsx', 'src/components/admin/content/region-editor.tsx', 'src/components/panel/action-controls.tsx'])
    assert.match(read(p), /if \(res\.warning\) toast\.warning\(res\.warning\);\s*else toast\.success/, p);
});
