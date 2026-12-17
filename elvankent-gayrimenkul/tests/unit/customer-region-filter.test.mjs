/**
 * Müşteri listesi · bölge süzgeci (il / ilçe / mahalle) — URL parametreleri ve hiyerarşi doğrulaması.
 *
 *  RF-01  il / ilce / mahalle yalnız pozitif tam sayı kimlik; boş, sıfır, eksi, ondalık, harf, çok uzun → yok sayılır
 *  RF-02  ilce il olmadan, mahalle ilce olmadan anlamsız → yok sayılır (üst düzey korunur)
 *  RF-03  hiyerarşi: başka ile ait ilçe / başka ilçeye ait mahalle düşürülür; bilinmeyen il → süzgeç yok
 *  RF-04  etiket ve URL parametreleri (sayfa bağlantıları, çip kaldırma)
 *  RF-05  "bugün" Türkiye takvim günüdür (Europe/Istanbul; crm_local_date ile aynı)
 *  RF-06  sorgu kuralı: etkin durum + geçerlilik + seçilen düzeyde birebir konum eşleşmesi
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  REGION_EMBED,
  applyRegionFilter,
  istanbulToday,
  parseRegionParams,
  regionLabel,
  regionSearchParams,
  resolveRegion,
} from '../../src/modules/crm/region-filter.ts';

describe('RF-01/02 parametre ayrıştırma', () => {
  test('geçerli üç düzey', () => {
    assert.deepEqual(parseRegionParams({ il: '6', ilce: '61', mahalle: '6100' }), { cityId: 6, districtId: 61, neighborhoodId: 6100 });
  });
  test('yalnız il / il + ilçe', () => {
    assert.deepEqual(parseRegionParams({ il: '34' }), { cityId: 34 });
    assert.deepEqual(parseRegionParams({ il: '34', ilce: '12' }), { cityId: 34, districtId: 12 });
  });
  test('dizi parametrede ilk değer', () => {
    assert.deepEqual(parseRegionParams({ il: ['6', '7'] }), { cityId: 6 });
  });
  for (const bad of ['', ' ', '0', '-1', '1.5', '6a', 'abc', '1e3', '0x10', '+6', '9999999999', ' 6']) {
    test(`geçersiz il ${JSON.stringify(bad)} → süzgeç yok`, () => {
      assert.equal(parseRegionParams({ il: bad, ilce: '5' }), undefined);
    });
  }
  test('il olmadan ilçe / mahalle → yok', () => {
    assert.equal(parseRegionParams({ ilce: '5' }), undefined);
    assert.equal(parseRegionParams({ ilce: '5', mahalle: '9' }), undefined);
  });
  test('ilçe olmadan mahalle → yalnız il', () => {
    assert.deepEqual(parseRegionParams({ il: '6', mahalle: '9' }), { cityId: 6 });
  });
  test('geçersiz ilçe → yalnız il (mahalle de düşer)', () => {
    assert.deepEqual(parseRegionParams({ il: '6', ilce: 'x', mahalle: '9' }), { cityId: 6 });
  });
  test('geçersiz mahalle → il + ilçe', () => {
    assert.deepEqual(parseRegionParams({ il: '6', ilce: '61', mahalle: '0' }), { cityId: 6, districtId: 61 });
  });
});

const TAX = {
  cities: [
    { id: 6, name: 'Ankara' },
    { id: 34, name: 'İstanbul' },
  ],
  districts: [
    { id: 61, city_id: 6, name: 'Etimesgut' },
    { id: 62, city_id: 6, name: 'Çankaya' },
    { id: 341, city_id: 34, name: 'Kadıköy' },
  ],
  neighborhoods: [
    { id: 6101, district_id: 61, name: 'Elvankent' },
    { id: 6201, district_id: 62, name: 'Kızılay' },
  ],
};

describe('RF-03 hiyerarşi', () => {
  test('tutarlı üç düzey ve etiket', () => {
    const r = resolveRegion({ cityId: 6, districtId: 61, neighborhoodId: 6101 }, TAX);
    assert.deepEqual(r.region, { cityId: 6, districtId: 61, neighborhoodId: 6101 });
    assert.equal(regionLabel(r), 'Ankara / Etimesgut / Elvankent');
  });
  test('bilinmeyen il → süzgeç yok', () => {
    assert.equal(resolveRegion({ cityId: 99 }, TAX).region, undefined);
  });
  test('başka ilin ilçesi düşer (il kalır)', () => {
    const r = resolveRegion({ cityId: 6, districtId: 341 }, TAX);
    assert.deepEqual(r.region, { cityId: 6 });
    assert.equal(regionLabel(r), 'Ankara');
  });
  test('başka ilçenin mahallesi düşer (il + ilçe kalır)', () => {
    const r = resolveRegion({ cityId: 6, districtId: 61, neighborhoodId: 6201 }, TAX);
    assert.deepEqual(r.region, { cityId: 6, districtId: 61 });
    assert.equal(regionLabel(r), 'Ankara / Etimesgut');
  });
  test('süzgeç yoksa etiket boş', () => {
    assert.equal(regionLabel(resolveRegion(undefined, TAX)), '');
  });
});

describe('RF-04 URL parametreleri', () => {
  test('düzeylere göre', () => {
    assert.deepEqual(regionSearchParams(undefined), {});
    assert.deepEqual(regionSearchParams({ cityId: 6 }), { il: '6' });
    assert.deepEqual(regionSearchParams({ cityId: 6, districtId: 61 }), { il: '6', ilce: '61' });
    assert.deepEqual(regionSearchParams({ cityId: 6, districtId: 61, neighborhoodId: 6101 }), { il: '6', ilce: '61', mahalle: '6101' });
  });
});

describe('RF-05 Türkiye takvim günü', () => {
  test('UTC 21:30 → İstanbul ertesi gün', () => {
    assert.equal(istanbulToday(new Date('2026-12-17T21:30:00Z')), '2026-12-18');
  });
  test('UTC 20:59 → aynı gün', () => {
    assert.equal(istanbulToday(new Date('2026-12-17T20:59:00Z')), '2026-12-17');
  });
});

describe('RF-06 sorgu kuralı', () => {
  const recorder = () => {
    const calls = [];
    const q = {
      eq: (col, v) => (calls.push(['eq', col, v]), q),
      or: (f, o) => (calls.push(['or', f, o?.referencedTable]), q),
    };
    return { q, calls };
  };
  test('gömülü kaynak iki düzeyde inner', () => {
    assert.match(REGION_EMBED, /^bolge:search_criteria!inner\(.*konum:search_criteria_locations!inner\(.*\)\)$/);
  });
  test('il düzeyi: etkin + geçerlilik + city_id', () => {
    const { q, calls } = recorder();
    applyRegionFilter(q, { cityId: 6 }, '2026-12-17');
    assert.deepEqual(calls, [
      ['eq', 'bolge.status', 'active'],
      ['or', 'valid_until.is.null,valid_until.gte.2026-12-17', 'bolge'],
      ['eq', 'bolge.konum.city_id', 6],
    ]);
  });
  test('ilçe düzeyi: district_id birebir (il de eşleşir)', () => {
    const { q, calls } = recorder();
    applyRegionFilter(q, { cityId: 6, districtId: 61 }, '2026-12-17');
    assert.deepEqual(calls.slice(2), [
      ['eq', 'bolge.konum.city_id', 6],
      ['eq', 'bolge.konum.district_id', 61],
    ]);
  });
  test('mahalle düzeyi: neighborhood_id birebir', () => {
    const { q, calls } = recorder();
    applyRegionFilter(q, { cityId: 6, districtId: 61, neighborhoodId: 6101 }, '2026-12-17');
    assert.deepEqual(calls.at(-1), ['eq', 'bolge.konum.neighborhood_id', 6101]);
  });
  test('geçersiz tarih metni reddedilir (sorguya enjeksiyon yok)', () => {
    const { q } = recorder();
    assert.throws(() => applyRegionFilter(q, { cityId: 6 }, '2026-12-17),id.not.is.null'));
  });
});
