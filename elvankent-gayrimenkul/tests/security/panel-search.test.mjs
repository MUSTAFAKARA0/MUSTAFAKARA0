/**
 * Panel araması gerçek PostgREST + Postgres üzerinde (yerel Supabase, yalnız sentetik ofis ve ilanlar): başlıkta geçmeyen
 * ilçe, mahalle ve semt adı ilanı bulur; başka ofisin ilanı gelmez. Çalıştırma: npm run test:rls
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import '../unit/register-alias.mjs';
import { crmFixture } from '../support/crm-fixture.mjs';

const { searchPanelListings } = await import('../../src/modules/properties/panel-search.ts');
const fx = crmFixture('pan');
const ok = (r) => (assert.ifError(r.error), r.data);

describe('panel araması (veritabanı)', { skip: fx.missing && 'Supabase anahtarları tanımlı değil' }, () => {
  let a;
  let b;
  let alias;
  let semt = true;
  before(async () => {
    a = await fx.makeOrg('a', { sahip: 'owner' });
    b = await fx.makeOrg('b', { sahip: 'owner' });
    const type = ok(await fx.service.from('property_types').select('id').eq('category', 'konut').limit(1).single()).id;
    const district = ok(await fx.service.from('districts').select('id, city_id').eq('slug', 'etimesgut').single());
    const hoods = ok(await fx.service.from('neighborhoods').select('id, slug').eq('district_id', district.id).in('slug', ['eryaman', 'elvan']));
    const hood = (slug) => hoods.find((h) => h.slug === slug).id;
    const add = (organization_id, title, neighborhood_id) => fx.service.from('properties').insert({
      organization_id, title, description: 'Yalnız yerelde duran sentetik ilan açıklaması; gerçek bir taşınmazı anlatmaz.', listing_type: 'sale', category: 'konut',
      property_type_id: type, city_id: district.city_id, district_id: district.id, neighborhood_id, price: 1_000_000, slug: '', reference_no: '', status: 'draft',
    });
    ok(await add(a.id, 'Bahçeli daire', hood('eryaman')));
    ok(await add(a.id, 'Güneyli daire', hood('elvan')));
    ok(await add(b.id, 'Komşu ofisin dairesi', hood('eryaman')));
    const added = await fx.service.from('neighborhood_aliases').insert({ neighborhood_id: hood('elvan'), name: 'Işıklı Deneme', slug: `isikli-deneme-${Date.now()}` }).select('id').single();
    if (added.error?.code === 'PGRST205') semt = false;
    else alias = ok(added).id;
  });
  after(async () => {
    if (alias) await fx.service.from('neighborhood_aliases').delete().eq('id', alias);
    await fx.cleanup();
  });

  const titles = async (q, org = a) => (await searchPanelListings(org.u.sahip.client, org.id, q)).map((r) => r.title).sort();

  test('PAN-01 mahalle ve ilçe adı başlıkta geçmese de ilanı bulur; başka ofisin ilanı gelmez', async () => {
    for (const q of ['Eryaman', 'eryaman', 'ERYAMAN']) assert.deepEqual(await titles(q), ['Bahçeli daire'], q);
    assert.deepEqual(await titles('etimesgut'), ['Bahçeli daire', 'Güneyli daire']);
    assert.deepEqual(await titles('Eryaman', b), ['Komşu ofisin dairesi']);
    // Başka ofisin kimliği verilse de satır güvenliği ilanı vermez
    assert.deepEqual(await searchPanelListings(a.u.sahip.client, b.id, 'Eryaman'), []);
  });

  test('PAN-02 mahalleye bağlı semt adı da bulur', async (t) => {
    if (!semt) return t.skip('semt adları bu veritabanında yok');
    assert.deepEqual(await titles('ışıklı'), ['Güneyli daire']);
  });

  test('PAN-03 başlık ve ilan numarası araması sürer; ilgisiz ad ve noktalama sonuç getirmez', async () => {
    assert.deepEqual(await titles('bahceli'), ['Bahçeli daire']);
    const [row] = await searchPanelListings(a.u.sahip.client, a.id, 'Eryaman');
    assert.deepEqual([row.neighborhood.name, row.district.name], ['Eryaman', 'Etimesgut']);
    assert.deepEqual(await titles(row.reference_no.toLowerCase()), ['Bahçeli daire']);
    for (const q of ['çankaya', '.*', 'a|b']) assert.deepEqual(await titles(q), [], q);
  });
});
