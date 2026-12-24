/**
 * Referans konum okumaları: bütün mahalle listesi okunmaz, eski şemada (kind sütunu ve semt tablosu yok) çalışır, aynı adlı ilçe
 * rastgele seçilmez. Gerçek modül ve istemci, sahte PostgREST (tests/support/postgrest-fake.mjs).
 */
process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://sahte.test';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'anon';

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { postgrestFake } from '../support/postgrest-fake.mjs';

const { getTaxonomy, neighborhoodBySlug, neighborhoodsByIds, neighborhoodsOfDistrict, resolveLocation } = await import('@/modules/properties/taxonomy');

const hood = (id, name, extra = {}) => ({ id, district_id: 7, name, slug: name.toLowerCase(), latitude: null, longitude: null, code: null, created_at: 'x', ...extra });
const NO_TABLE = { status: 404, body: { code: 'PGRST205', message: "Could not find the table 'public.neighborhood_aliases' in the schema cache", details: null, hint: null } };

async function run(answer, fn) {
  const fake = postgrestFake(answer);
  const original = globalThis.fetch;
  const inits = [];
  globalThis.fetch = (input, init) => (inits.push(init), fake.fetch(input, init));
  try {
    return { result: await fn(), calls: fake.calls, inits };
  } finally {
    globalThis.fetch = original;
  }
}

describe('referans konum okumaları', () => {
  test('TK-01 getTaxonomy mahalle okumaz', async () => {
    const { result, calls } = await run(() => [], getTaxonomy);
    assert.deepEqual(calls.map((c) => c.table).sort(), ['cities', 'districts', 'features', 'property_types']);
    assert.equal('neighborhoods' in result, false);
  });

  test('TK-02 eski şema: kind yoksa mahalle, semt tablosu yoksa boş; sütun adı istenmez, ada göre Türkçe sıra', async () => {
    const { result, calls, inits } = await run(({ table }) => (table === 'neighborhoods' ? [hood(1, 'Şafak'), hood(2, 'Sakarya'), hood(3, 'Çamlık')] : NO_TABLE), () => neighborhoodsOfDistrict(7));
    assert.deepEqual(result.map((n) => [n.name, n.kind, n.aliases]), [['Çamlık', 'mahalle', []], ['Sakarya', 'mahalle', []], ['Şafak', 'mahalle', []]]);
    assert.deepEqual(Object.keys(result[0]).sort(), ['aliases', 'district_id', 'id', 'kind', 'latitude', 'longitude', 'name', 'slug']);
    const q = calls.find((c) => c.table === 'neighborhoods').params;
    assert.deepEqual([q.get('select'), q.get('district_id')], ['*', 'eq.7']);
    for (const i of inits) assert.deepEqual(i.next, { revalidate: 3600, tags: ['taxonomy'] });
  });

  test('TK-03 yeni şema: tür korunur, semt adı bağlı olduğu mahalleye yazılır ve yalnız o ilçe sorulur', async () => {
    const { result, calls } = await run(
      ({ table }) =>
        table === 'neighborhoods'
          ? [hood(1, 'Elvan', { kind: 'mahalle' }), hood(2, 'Yusuf', { kind: 'koy' }), hood(3, 'Zafer', { kind: 'semt' })]
          : [{ neighborhood_id: 1, name: 'Elvankent', slug: 'elvankent' }],
      () => neighborhoodsOfDistrict(7),
    );
    assert.deepEqual(result.map((n) => [n.name, n.kind, n.aliases.map((a) => a.name)]), [['Elvan', 'mahalle', ['Elvankent']], ['Yusuf', 'koy', []], ['Zafer', 'semt', []]]);
    assert.equal(calls.find((c) => c.table === 'neighborhood_aliases').params.get('neighborhoods.district_id'), 'eq.7');
  });

  test('TK-04 ilçede 1.000 satırdan fazlası kesilmez', async () => {
    const all = Array.from({ length: 1500 }, (_, i) => hood(i + 1, `M${i}`));
    const { result, calls } = await run(({ table }) => (table === 'neighborhoods' ? all : []), () => neighborhoodsOfDistrict(7));
    assert.equal(result.length, 1500);
    assert.deepEqual(calls.filter((c) => c.table === 'neighborhoods').map((c) => c.params.get('order')), ['id.asc', 'id.asc']);
  });

  test('TK-05 yalnız "semt tablosu yok" yutulur; yetki hatası, başka tablonun yokluğu ve mahalle hatası gizlenmez', async () => {
    const fail = (status, code, message) => ({ status, body: { code, message, details: null, hint: null } });
    for (const err of [fail(403, '42501', 'permission denied for table neighborhood_aliases'), fail(404, '42P01', 'relation "public.neighborhoods" does not exist')])
      await assert.rejects(run(({ table }) => (table === 'neighborhoods' ? [] : err), () => neighborhoodsOfDistrict(7)), /Semt adları yüklenemedi/);
    await assert.rejects(run(({ table }) => (table === 'neighborhoods' ? fail(403, '42501', 'x') : []), () => neighborhoodsOfDistrict(7)), /Mahalleler yüklenemedi/);
  });

  test('TK-06 neighborhoodsByIds: yinelenen kimlik bir kez, 100\'lük parçalar; boş liste istek atmaz', async () => {
    const ids = Array.from({ length: 230 }, (_, i) => i + 1);
    const { result, calls } = await run(({ params }) => params.get('id').slice(4, -1).split(',').map((id) => hood(Number(id), `M${id}`)), () => neighborhoodsByIds([...ids, 1, 2]));
    assert.deepEqual(calls.map((c) => c.params.get('id').split(',').length), [100, 100, 30]);
    assert.deepEqual(result.map((n) => n.id).sort((a, b) => a - b), ids);
    assert.equal((await run(() => [], () => neighborhoodsByIds([]))).calls.length, 0);
  });
});

describe('adres çözümü', () => {
  const place = (id, name, slug, extra) => ({ id, name, slug, latitude: null, longitude: null, ...extra });
  const tax = {
    cities: [place(1, 'Ankara', 'ankara'), place(2, 'Bolu', 'bolu'), place(3, 'Uşak', 'usak')],
    districts: [place(7, 'Sincan', 'sincan', { city_id: 1 }), place(8, 'Merkez', 'merkez', { city_id: 2 }), place(9, 'Merkez', 'merkez', { city_id: 3 })],
  };
  const answer = ({ params }) => (params.get('district_id') === 'eq.7' ? [hood(70, 'Fatih')] : []);
  const at = (...args) => run(answer, () => resolveLocation(tax, ...args));

  test('TK-07 il, ilçe ve mahalle çözülür; yalnız seçilen ilçe sorulur, semt tablosuna gidilmez', async () => {
    const { result, calls } = await at('ankara', 'sincan', 'fatih');
    assert.deepEqual([result.city.id, result.district.id, result.neighborhood.id, result.invalid], [1, 7, 70, false]);
    assert.deepEqual(calls.map((c) => [c.table, c.params.get('district_id')]), [['neighborhoods', 'eq.7']]);
    assert.equal((await at('ankara', 'sincan')).calls.length, 0, 'mahalle istenmediyse okuma yok');
    assert.deepEqual((await at()).result, { city: undefined, district: undefined, neighborhood: undefined, invalid: false });
  });

  test('TK-08 il verilmeden tek ildeki ilçe çözülür; iki ildeki ad belirsizdir ve ilk aday seçilmez', async () => {
    assert.equal((await at(undefined, 'sincan')).result.city.id, 1);
    const { result, calls } = await at(undefined, 'merkez', 'fatih');
    assert.deepEqual([result.invalid, result.district, result.ambiguousCities.map((c) => c.slug)], [true, undefined, ['bolu', 'usak']]);
    assert.equal(calls.length, 0);
    assert.equal((await at('usak', 'merkez')).result.district.id, 9);
  });

  test('TK-09 bilinmeyen il, ilçe, mahalle ya da ilçesiz mahalle geçersizdir', async () => {
    for (const args of [['yok'], ['ankara', 'merkez'], ['ankara', 'sincan', 'yok'], ['ankara', undefined, 'fatih']]) {
      const { result } = await at(...args);
      assert.deepEqual([result.invalid, result.ambiguousCities], [true, undefined], args.join('/'));
    }
    assert.equal((await run(answer, () => neighborhoodBySlug(7, 'fatih'))).result.id, 70);
  });
});
