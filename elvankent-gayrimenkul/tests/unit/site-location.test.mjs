/**
 * Ofis sitesinin konum okumaları: adres çözümü yalnız ilgili ilçeyi sorar, aynı adlı ilçede rastgele il seçilmez, noktası
 * olmayan mahalle ilçe merkezine düşer ve "yaklaşık" yazılır, ziyaretçiye yalnız seçtiği ilin / ilçenin listesi gider.
 * Gerçek modüller ve istemci, sahte PostgREST (tests/support/postgrest-fake.mjs).
 */
process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://sahte.test';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'anon';

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { describe, test } from 'node:test';
import { postgrestFake, uuid } from '../support/postgrest-fake.mjs';

// Çizim modülü (.tsx) Node'da yüklenmez; bölge okuması onu kullanmaz (yalnız test)
register('data:text/javascript,' + encodeURIComponent("export async function resolve(s, c, n) { return s === '@/modules/content/markdown' ? { url: 'data:text/javascript,export const fillPlaceholders = String', shortCircuit: true } : n(s, c); }"), import.meta.url);

const { resolveListingRoute } = await import('@/modules/properties/routes');
const { getMapPoints, getPublicPropertyBySlug, searchProperties } = await import('@/modules/properties/queries');
const { getSearchOptions } = await import('@/modules/properties/search-options');
const { getRegionPageBySlug } = await import('@/modules/content/queries');
const { locationDisplay } = await import('@/modules/properties/location-display');

const ORG = uuid(1);
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const place = (id, name, slug, extra) => ({ id, name, slug, latitude: null, longitude: null, ...extra });
const CITIES = [place(1, 'Ankara', 'ankara'), place(2, 'Bolu', 'bolu'), place(3, 'Uşak', 'usak'), place(4, 'Afyonkarahisar', 'afyonkarahisar')];
const DISTRICTS = [
  place(7, 'Sincan', 'sincan', { city_id: 1 }),
  place(10, 'Kahramankazan', 'kahraman-kazan', { city_id: 1 }),
  place(8, 'Merkez', 'merkez', { city_id: 2 }),
  place(9, 'Merkez', 'merkez', { city_id: 3 }),
];
// Eski şema: kind sütunu yok
const HOODS = [
  place(70, 'Fatih', 'fatih', { district_id: 7 }),
  place(71, 'Yeni Mahalle', 'yeni-mahalle', { district_id: 7 }),
  place(80, 'Fatih', 'fatih', { district_id: 8 }),
  place(90, 'Fatih', 'fatih', { district_id: 9 }),
  place(100, 'Saray', 'saray', { district_id: 10 }),
];
const count = (city, district, hood, n = 1) => ({
  city_slug: city, city_name: CITIES.find((c) => c.slug === city).name, district_slug: district, district_name: DISTRICTS.find((d) => d.slug === district).name,
  neighborhood_slug: hood, neighborhood_name: hood && HOODS.find((h) => h.slug === hood).name, listing_count: n,
});

async function run(fn, extra = {}) {
  const fake = postgrestFake((call) => {
    if (extra[call.table]) return typeof extra[call.table] === 'function' ? extra[call.table](call) : extra[call.table];
    if (call.table === 'cities') return CITIES;
    if (call.table === 'districts') return DISTRICTS;
    if (call.table === 'neighborhoods') return HOODS.filter((h) => `eq.${h.district_id}` === call.params.get('district_id'));
    return [];
  });
  const original = globalThis.fetch;
  globalThis.fetch = fake.fetch;
  try {
    return { result: await fn(), calls: fake.calls, hoodCalls: fake.calls.filter((c) => c.table === 'neighborhoods').map((c) => c.params.get('district_id')) };
  } finally {
    globalThis.fetch = original;
  }
}

describe('adres → bölge', () => {
  const at = (slug) => run(() => resolveListingRoute(slug, null));

  test('SK-01 il, ilçe ve mahalle adresi çözülür; mahalle yalnız o ilçede sorulur', async () => {
    const hood = await at('ankara-sincan-fatih');
    assert.deepEqual(hood.result.preset, { city: 'ankara', district: 'sincan', neighborhood: 'fatih' });
    assert.deepEqual([hood.result.path, hood.result.region.fullName, hood.hoodCalls], ['/ankara-sincan-fatih', 'Sincan, Fatih', ['eq.7']]);
    for (const [slug, name] of [['ankara', 'Ankara'], ['ankara-sincan', 'Ankara Sincan']]) {
      const { result, hoodCalls } = await at(slug);
      assert.deepEqual([result.region.fullName, hoodCalls], [name, []]);
    }
  });

  test('SK-02 tireli adlar ve iki ildeki Merkez doğru bölünür', async () => {
    const hyphen = await at('ankara-kahraman-kazan-saray');
    assert.deepEqual([hyphen.result.region.neighborhood.id, hyphen.hoodCalls], [100, ['eq.10']]);
    assert.equal((await at('ankara-sincan-yeni-mahalle')).result.region.neighborhood.id, 71);
    assert.equal((await at('bolu-merkez-fatih')).result.region.neighborhood.id, 80);
    assert.equal((await at('usak-merkez-fatih')).result.region.neighborhood.id, 90);
    assert.equal((await at('usak-merkez')).result.region.district.id, 9);
  });

  test('SK-03 bilinmeyen adres null döner; il ya da ilçe tutmuyorsa mahalle hiç sorulmaz', async () => {
    assert.equal((await at('ankara-sincan-yok')).result, null);
    for (const slug of ['yok', 'ankara-yok', 'bolu-sincan-fatih', 'merkez-fatih']) {
      const { result, hoodCalls } = await at(slug);
      assert.deepEqual([result, hoodCalls], [null, []], slug);
    }
  });
});

describe('ilan araması · aynı adlı ilçeler', () => {
  const search = (query, counts) => run(() => searchProperties(ORG, { sort: 'yeni', page: 1, ...query }), { 'rpc/region_listing_counts': counts, properties: { rows: [], count: 5 } });
  const list = (calls) => calls.find((c) => c.table === 'properties')?.params;

  test('SK-04 il yoksa ofisin ilanı olan tek il seçilir', async () => {
    const { result, calls } = await search({ district: 'merkez' }, [count('usak', 'merkez', 'fatih'), count('ankara', 'sincan', null)]);
    assert.deepEqual([list(calls).get('city_id'), list(calls).get('district_id'), result.total, result.cityChoices], ['eq.3', 'eq.9', 5, undefined]);
    const hood = await search({ district: 'merkez', neighborhood: 'fatih' }, [count('usak', 'merkez', 'fatih'), count('bolu', 'merkez', null)]);
    assert.equal(list(hood.calls).get('neighborhood_id'), 'eq.90', 'mahallesi tutan tek il');
  });

  test('SK-05 iki ilde ilan varsa il sorulur, hiçbirinde yoksa sonuç boştur; ilanlar rastgele ilden gelmez', async () => {
    const two = await search({ district: 'merkez' }, [count('usak', 'merkez', 'fatih'), count('bolu', 'merkez', null)]);
    assert.deepEqual([two.result.cityChoices, two.result.total, list(two.calls)], [[{ slug: 'bolu', name: 'Bolu' }, { slug: 'usak', name: 'Uşak' }], 0, undefined]);
    const none = await search({ district: 'merkez' }, []);
    assert.deepEqual([none.result.cityChoices, none.result.items, list(none.calls)], [undefined, [], undefined]);
  });

  test('SK-06 il varsa ya da ad tek ildeyse ilan sayıları ayrıca sorulmaz; bilinmeyen yer boş sonuçtur', async () => {
    for (const [query, id] of [[{ city: 'bolu', district: 'merkez' }, 'eq.8'], [{ district: 'sincan' }, 'eq.7']]) {
      const { calls } = await search(query, []);
      assert.equal(list(calls).get('district_id'), id);
      assert.equal(calls.some((c) => c.table === 'rpc/region_listing_counts'), false);
    }
    const { result, calls } = await search({ city: 'ankara', district: 'merkez' }, []);
    assert.deepEqual([result.total, result.cityChoices, list(calls)], [0, undefined, undefined]);
  });

  test('SK-07 filtre seçenekleri: mahalle hangi ilin ilçesinde olduğunu taşır', async () => {
    const { result, hoodCalls } = await run(() => getSearchOptions(ORG), { 'rpc/region_listing_counts': [count('bolu', 'merkez', 'fatih', 2), count('usak', 'merkez', 'fatih', 3)] });
    assert.deepEqual(result.neighborhoods, [
      { slug: 'fatih', name: 'Fatih', citySlug: 'bolu', districtSlug: 'merkez', count: 2 },
      { slug: 'fatih', name: 'Fatih', citySlug: 'usak', districtSlug: 'merkez', count: 3 },
    ]);
    assert.deepEqual(hoodCalls, [], 'mahalle tablosu okunmaz');
  });
});

describe('noktası olmayan mahalle', () => {
  const loc = (name, latitude, longitude) => ({ slug: name, name, latitude, longitude });
  const region = async (extra) => (await run(() => getRegionPageBySlug(ORG, 'x'), {
    region_pages: { status: 200, body: { id: uuid(5), slug: 'x', name: 'X', intro: null, body: '', faqs: [], seo_title: null, seo_description: null, city_id: 1, district_id: 7, neighborhood_id: 70, city: loc('ankara', 39.9, 32.8), district: loc('sincan', '39.97', '32.58'), neighborhood: loc('fatih', 39.98, 32.57), ...extra } },
  })).result;

  test('SK-08 bölge sayfası mahallenin, o yoksa ilçenin, o da yoksa ilin noktasını gösterir', async () => {
    const at = (r) => [r.latitude, r.longitude, r.pointLevel];
    assert.deepEqual(at(await region({})), [39.98, 32.57, 'neighborhood']);
    assert.deepEqual(at(await region({ neighborhood: loc('fatih', null, null) })), [39.97, 32.58, 'district']);
    assert.deepEqual(at(await region({ neighborhood: loc('fatih', null, null), district: loc('sincan', null, null) })), [39.9, 32.8, 'city']);
    assert.deepEqual(at(await region({ neighborhood_id: null, neighborhood: null })), [39.97, 32.58, 'district']);
    assert.deepEqual(at(await region({ neighborhood: null, district: null, city: loc('ankara', null, null) })), [null, null, null]);
  });

  const row = (extra) => ({ id: uuid(6), slug: 'ilan', location_precision: 'neighborhood', public_latitude: '39.97', public_longitude: '32.58', price: 1, neighborhood: { id: 70, ...loc('fatih', null, null) }, ...extra });

  test('SK-09 ilan sayfası ve sonuç haritası ilçe merkezini tanır; yayın noktası aynen kalır, mahalle noktası dışarı verilmez', async () => {
    const cases = [
      [{}, true],
      [{ neighborhood: null }, true],
      [{ neighborhood: { id: 70, ...loc('fatih', 39.98, 32.57) } }, false],
      [{ location_precision: 'approximate' }, false],
      [{ location_precision: 'exact' }, false],
    ];
    for (const [extra, expected] of cases) {
      const detail = (await run(() => getPublicPropertyBySlug(ORG, 'ilan'), { properties: { status: 200, body: row(extra) } })).result;
      assert.deepEqual([detail.atDistrictCenter, detail.latitude, detail.longitude], [expected, 39.97, 32.58], JSON.stringify(extra));
      assert.doesNotMatch(JSON.stringify(detail), /39\.98|32\.57/);
      const [point] = (await run(() => getMapPoints(ORG, [uuid(6)]), { properties: [row(extra)] })).result;
      assert.deepEqual(point, { id: uuid(6), lat: 39.97, lng: 32.58, precision: row(extra).location_precision, atDistrictCenter: expected });
    }
  });

  test('SK-10 ölçek ve yazı: yalnız ilçe merkezi değişir, öbür üç durum eskisi gibidir', () => {
    assert.deepEqual(locationDisplay({ precision: 'neighborhood', atDistrictCenter: true }), { mode: 'area', radiusMeters: 3500, zoom: 12, note: 'Yaklaşık: ilçe merkezi' });
    assert.deepEqual(locationDisplay({ precision: 'neighborhood' }), { mode: 'area', radiusMeters: 700, zoom: 14, note: 'Sadece mahalle gösterilmektedir.' });
    assert.deepEqual(locationDisplay({ precision: 'approximate' }), { mode: 'area', radiusMeters: 300, zoom: 15, note: 'Yaklaşık konum (~200 m) gösterilmektedir.' });
    assert.deepEqual(locationDisplay({ precision: 'exact' }), { mode: 'pin', radiusMeters: 300, zoom: 15, note: null });
  });
});

describe('ziyaretçiye giden liste', () => {
  test('SK-11 iletişim sayfası bütün ilçeleri göndermez; ilçe ve mahalle eylemleri yalnız seçileni döner, hatayı boş liste göstermez', () => {
    assert.match(read('src/app/t/[tenant]/iletisim/page.tsx'), /districts: \(t\.cities\.length === 1 \? t\.districts : \[\]\)\.map\(/);
    const src = read('src/app/actions/public.ts');
    const body = (name) => src.slice(src.indexOf(`export async function ${name}`)).split('\n}\n')[0];
    assert.match(body('getPublicDistricts'), /\.districts\.filter\(\(d\) => d\.city_id === id\.data\)/);
    assert.match(body('getPublicNeighborhoods'), /neighborhoodsOfDistrict\(id\.data\)/);
    for (const name of ['getPublicDistricts', 'getPublicNeighborhoods']) assert.match(body(name), /if \(!id\.success\) return null;[\s\S]*catch \{\n {4}return null;/, name);
    // İlçe sorgusu dışında mahalle tablosunu okuyan ziyaretçi kodu yok
    for (const f of ['src/modules/properties/routes.ts', 'src/modules/properties/queries.ts', 'src/modules/properties/search-options.ts', 'src/modules/content/queries.ts']) assert.doesNotMatch(read(f), /from\('neighborhoods'\)|tax\.neighborhoods/, f);
  });
});
