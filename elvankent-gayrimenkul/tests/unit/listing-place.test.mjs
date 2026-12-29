/**
 * İlanın haritadaki yeri: yayın noktası yoksa mahalle → ilçe → il merkezi, dürüst yazı, dış harita bağlantısı (yaklaşıkta koordinat yok).
 * Ekran: tests/e2e/harita.spec.ts
 */
process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://sahte.test';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'anon';

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { postgrestFake, uuid } from '../support/postgrest-fake.mjs';
import { externalMapLink, listingPlace, placeDisplay, placeLevelOf } from '@/modules/properties/location-display';

const { getMapPoints, getPublicPropertyBySlug } = await import('@/modules/properties/queries');
const { getListingSurroundings } = await import('@/modules/properties/surroundings');

const at = (latitude, longitude) => ({ latitude, longitude });
const NONE = at(null, null);
const HOOD = at('39.980000', '32.570000');
const DISTRICT = at(39.97, 32.58);
const CITY = at(39.92, 32.85);
const base = { latitude: null, longitude: null, precision: 'approximate', neighborhood: HOOD, district: DISTRICT, city: CITY };

describe('yedek nokta', () => {
  test('LP-01 yayın noktası varsa o kullanılır, düzeyi gösterimden gelir', () => {
    const pub = { ...base, latitude: 39.95, longitude: 32.6 };
    assert.deepEqual(listingPlace({ ...pub, precision: 'exact' }), { lat: 39.95, lng: 32.6, level: 'exact' });
    assert.deepEqual(listingPlace(pub), { lat: 39.95, lng: 32.6, level: 'approximate' });
    assert.equal(listingPlace({ ...pub, precision: 'neighborhood' }).level, 'neighborhood');
    assert.equal(listingPlace({ ...pub, precision: 'neighborhood', neighborhood: NONE }).level, 'district');
  });

  test('LP-02 yayın noktası yoksa mahalle → ilçe → il merkezi; hiçbiri yoksa null. "Kesin" seçili olsa da iğne çıkmaz', () => {
    for (const precision of ['exact', 'approximate', 'neighborhood']) {
      assert.deepEqual(listingPlace({ ...base, precision }), { lat: 39.98, lng: 32.57, level: 'neighborhood' }, precision);
      assert.deepEqual(listingPlace({ ...base, precision, neighborhood: null }), { lat: 39.97, lng: 32.58, level: 'district' }, precision);
      assert.deepEqual(listingPlace({ ...base, precision, neighborhood: NONE, district: NONE }), { lat: 39.92, lng: 32.85, level: 'city' }, precision);
      assert.equal(listingPlace({ ...base, precision, neighborhood: null, district: null, city: NONE }), null);
    }
    // Yarım nokta nokta sayılmaz
    assert.equal(listingPlace({ ...base, latitude: 39.95 }).level, 'neighborhood');
  });

  test('LP-03 ölçek ve yazı düzeye göre dürüst: kesin olmayan hiçbir düzey iğne değildir ve "Yaklaşık" der', () => {
    assert.deepEqual([placeDisplay('exact').mode, placeDisplay('exact').badge], ['pin', 'Kesin konum']);
    const badges = { approximate: 'Yaklaşık konum', neighborhood: 'Yaklaşık: mahalle', district: 'Yaklaşık: ilçe merkezi', city: 'Yaklaşık: il merkezi' };
    let radius = 0;
    let zoom = 99;
    for (const [level, badge] of Object.entries(badges)) {
      const d = placeDisplay(level);
      assert.deepEqual([d.mode, d.badge], ['area', badge], level);
      assert.ok(d.radiusMeters > radius && d.zoom <= zoom, `${level}: daha geniş alan`);
      assert.match(d.explain, /\.$/);
      [radius, zoom] = [d.radiusMeters, d.zoom];
    }
    for (const level of ['district', 'city']) assert.match(placeDisplay(level).explain, /ilanın yeri değil/);
  });
});

describe('dış harita bağlantısı', () => {
  const names = { neighborhoodName: 'Elvankent', districtName: 'Etimesgut', cityName: 'Ankara' };
  const query = (href) => new URL(href).searchParams.get('query');

  test('LP-04 yalnız kesin konum noktayla açılır; öteki düzeylerde bağlantıda koordinat yok, yalnız ad var', () => {
    const exact = externalMapLink({ place: { lat: 39.95, lng: 32.6, level: 'exact' }, ...names });
    assert.deepEqual([query(exact.href), exact.label], ['39.95,32.6', "Google Haritalar'da aç"]);
    for (const level of ['approximate', 'neighborhood', 'district', 'city']) {
      const link = externalMapLink({ place: { lat: 39.95, lng: 32.6, level }, ...names });
      assert.equal(query(link.href), 'Elvankent, Etimesgut, Ankara', level);
      assert.doesNotMatch(decodeURIComponent(link.href), /39[.,]9|32[.,]6/, level);
      assert.equal(link.label, "Google Haritalar'da mahalleyi ara");
    }
    const district = externalMapLink({ place: null, ...names, neighborhoodName: null });
    assert.deepEqual([query(district.href), district.label], ['Etimesgut, Ankara', "Google Haritalar'da ilçeyi ara"]);
    assert.equal(externalMapLink({ place: null, neighborhoodName: null, districtName: '', cityName: '' }), null);
  });
});

async function run(fn, tables) {
  const fake = postgrestFake((call) => {
    const answer = tables[call.table];
    return typeof answer === 'function' ? answer(call) : (answer ?? []);
  });
  const original = globalThis.fetch;
  globalThis.fetch = fake.fetch;
  try {
    return { result: await fn(), calls: fake.calls };
  } finally {
    globalThis.fetch = original;
  }
}
const loc = (id, name, p) => ({ id, slug: name.toLowerCase(), name, ...p });
const ROW = {
  id: uuid(6), slug: 'ilan', title: 'İlan', status: 'published', location_precision: 'approximate', public_latitude: null, public_longitude: null, price: 1, currency: 'TRY',
  city: loc(1, 'Ankara', CITY), district: loc(7, 'Sincan', DISTRICT), neighborhood: loc(70, 'Fatih', NONE),
};

describe('okumalar', () => {
  test('LP-05 ilan sayfası: noktasız ilan yedek yer taşır, yayın noktası alanları boş kalır (arama motoruna geo gitmez)', async () => {
    const detail = (await run(() => getPublicPropertyBySlug(uuid(1), 'ilan'), { properties: { status: 200, body: { ...ROW, location_precision: 'exact' } } })).result;
    assert.deepEqual(detail.place, { lat: 39.97, lng: 32.58, level: 'district' });
    assert.deepEqual([detail.latitude, detail.longitude], [null, null]);
  });

  test('LP-06 sonuç haritası: noktasız ilan da girer, düzeyi bellidir', async () => {
    const points = async (extra) => (await run(() => getMapPoints(uuid(1), [uuid(6)]), { properties: [{ ...ROW, ...extra }] })).result.map((p) => [p.lat, p.lng, placeLevelOf(p)]);
    assert.deepEqual(await points({}), [[39.97, 32.58, 'district']]);
    assert.deepEqual(await points({ neighborhood: loc(70, 'Fatih', HOOD) }), [[39.98, 32.57, 'neighborhood']]);
    assert.deepEqual(await points({ district: loc(7, 'Sincan', NONE) }), [[39.92, 32.85, 'city']]);
    assert.deepEqual(await points({ location_precision: 'exact', public_latitude: '39.95', public_longitude: '32.6' }), [[39.95, 32.6, 'exact']]);
    assert.deepEqual(await points({ district: null, neighborhood: null, city: loc(1, 'Ankara', NONE) }), []);
  });

  test('LP-07 çevredeki ilanlar: aynı ofis ve ilçe, yayında, en çok 12, yalnız yayın noktası; gizli konum tablosu okunmaz', async () => {
    const p = { id: uuid(6), districtId: 7, neighborhoodId: 70, citySlug: 'ankara', districtSlug: 'sincan' };
    const count = (district_slug, listing_count) => ({ city_slug: 'ankara', city_name: 'Ankara', district_slug, district_name: district_slug, neighborhood_slug: null, neighborhood_name: null, listing_count });
    const { result, calls } = await run(() => getListingSurroundings(uuid(1), p), {
      properties: [{ id: uuid(8), slug: 'oteki', title: 'Öteki', price: 4_200_000, currency: 'TRY', listing_type: 'sale', location_precision: 'neighborhood', public_latitude: '39.97', public_longitude: '32.58', neighborhood: null, cover: [] }],
      'rpc/region_listing_counts': [count('sincan', 3), count('sincan', 2), count('mamak', 9)],
    });
    const q = calls.find((c) => c.table === 'properties').params;
    assert.deepEqual(
      ['organization_id', 'district_id', 'status', 'deleted_at', 'id', 'limit'].map((k) => q.get(k)),
      [`eq.${uuid(1)}`, 'eq.7', 'eq.published', 'is.null', `neq.${uuid(6)}`, '12'],
    );
    assert.deepEqual(q.getAll('public_latitude'), ['not.is.null']);
    assert.equal(calls.some((c) => c.table === 'property_locations'), false);
    assert.equal(result.districtCount, 5);
    assert.deepEqual(result.nearby, [{ id: uuid(8), href: '/ilan/oteki', title: 'Öteki', lat: 39.97, lng: 32.58, price: '4,2 M ₺', priceLabel: '₺4.200.000', approximate: true, note: 'Yaklaşık: ilçe merkezi', cover: null }]);
  });
});
