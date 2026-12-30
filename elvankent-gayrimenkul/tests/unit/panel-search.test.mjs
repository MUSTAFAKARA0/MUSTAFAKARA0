/** Panel araması: semt tablosu olmayan veritabanında arama sürer; başka okuma hatası boş sonuç sayılmaz. Gerçek sonuç: tests/security/panel-search.test.mjs */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { postgrestFake, uuid } from '../support/postgrest-fake.mjs';
import { searchPanelListings } from '@/modules/properties/panel-search';

const fail = (code) => ({ status: 400, body: { code, message: 'hata' } });

test('PAN-10 semt tablosu yoksa ilçe ve mahalleyle yeniden aranır', async () => {
  const fake = postgrestFake((c) => (c.params.get('select').includes('neighborhood_aliases') ? fail('PGRST200') : [{ id: uuid(2) }]));
  assert.deepEqual(await searchPanelListings(fake.supabase, uuid(1), 'eryaman'), [{ id: uuid(2) }]);
  assert.equal(fake.calls.length, 2);
  assert.match(fake.calls[1].params.get('or'), /in_district\.not\.is\.null,in_neighborhood\.not\.is\.null\)$/);
});

test('PAN-11 başka hata gizlenmez; ilan numarası tek istekle aranır', async () => {
  const broken = postgrestFake(() => fail('57014'));
  await assert.rejects(searchPanelListings(broken.supabase, uuid(1), 'eryaman'), /İlan araması yapılamadı/);
  assert.equal(broken.calls.length, 1);
  const fake = postgrestFake(() => []);
  await searchPanelListings(fake.supabase, uuid(1), 'eg-2026-0001');
  assert.deepEqual(fake.calls.map((c) => [c.params.get('reference_no'), c.params.get('or')]), [['eq.EG-2026-0001', null]]);
});
