/**
 * Müşteri listesi · bölge süzgeci (il / ilçe / mahalle) — URL parametreleri ve hiyerarşi doğrulaması.
 *
 *  RF-01  il / ilce / mahalle yalnız pozitif tam sayı kimlik; boş, sıfır, eksi, ondalık, harf, çok uzun → yok sayılır
 *  RF-02  ilce il olmadan, mahalle ilce olmadan anlamsız → yok sayılır (üst düzey korunur)
 *  RF-03  hiyerarşi: başka ile ait ilçe / başka ilçeye ait mahalle düşürülür; bilinmeyen il → süzgeç yok
 *  RF-04  etiket ve URL parametreleri (sayfa bağlantıları, çip kaldırma)
 *  RF-05  "bugün" Türkiye takvim günüdür (Europe/Istanbul; crm_local_date ile aynı)
 *  RF-06  sorgu kuralı: etkin durum + geçerlilik + seçilen düzeyde birebir konum eşleşmesi
 *  RF-07  sorgu hatası sınıflandırma: yalnız kriter tablolarının eksik ilişki / sütunu "kullanılamıyor"; diğer her hata beklenmeyen
 *  RF-08  listCustomersV2: beklenen hata → kullanılamıyor + hata raporu; beklenmeyen → hata raporu + istisna; arşiv varsayılanı korunur
 *  RF-09  kriter okuma izni olmayan: URL'deki il / ilce / mahalle yok sayılır (süzgeç uygulanmaz)
 *  RF-10  sayfa bağlantıları: 2. sayfa bölge parametrelerini korur; süzgeci kaldır bağlantısı diğer süzgeçleri korur
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  REGION_EMBED,
  applyRegionFilter,
  classifyRegionError,
  customerListHref,
  istanbulToday,
  parseRegionParams,
  regionFromSearchParams,
  regionLabel,
  regionSearchParams,
  resolveRegion,
} from '../../src/modules/crm/region-filter.ts';
import { listCustomersV2 } from '@/modules/crm/customers';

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

describe('RF-07 sorgu hatası sınıflandırma', () => {
  const expected = [
    { code: '42P01', message: 'relation "public.search_criteria" does not exist' },
    { code: '42P01', message: 'relation "search_criteria_locations" does not exist' },
    { code: 'PGRST205', message: "Could not find the table 'public.search_criteria_locations' in the schema cache" },
    { code: 'PGRST200', message: "Could not find a relationship between 'customers' and 'search_criteria' in the schema cache" },
    { code: 'PGRST200', message: "Could not find a relationship between 'search_criteria' and 'search_criteria_locations' in the schema cache" },
    { code: '42703', message: 'column search_criteria_1.valid_until does not exist' },
    { code: '42703', message: 'column search_criteria_locations_2.neighborhood_id does not exist' },
  ];
  for (const e of expected) {
    test(`beklenen: ${e.code} ${e.message.slice(0, 50)}`, () => assert.equal(classifyRegionError(e), 'unavailable'));
  }
  const unexpected = [
    // Müşteri tablosunda tanımsız sütun: gerçek yazım / şema hatası, gizlenmemeli
    { code: '42703', message: 'column customers.archived_att does not exist' },
    // Kriter tablosunda süzgecin kullanmadığı (yazım hatalı) sütun
    { code: '42703', message: 'column search_criteria_1.statuz does not exist' },
    { code: '42P01', message: 'relation "public.customer_tag_links" does not exist' },
    { code: 'PGRST205', message: "Could not find the table 'public.customer_tags' in the schema cache" },
    { code: 'PGRST200', message: "Could not find a relationship between 'customers' and 'customer_tag_links' in the schema cache" },
    { code: 'PGRST204', message: "Could not find the 'status' column of 'search_criteria' in the schema cache" },
    { code: '57014', message: 'canceling statement due to statement timeout' },
    { code: '42501', message: 'permission denied for table search_criteria' },
    { code: undefined, message: 'fetch failed' },
    { code: null, message: null },
  ];
  for (const e of unexpected) {
    test(`beklenmeyen: ${e.code} ${String(e.message).slice(0, 50)}`, () => assert.equal(classifyRegionError(e), 'unexpected'));
  }
});

/** Zincirlenebilir sahte sorgu kurucusu: çağrıları kaydeder, tabloya göre sonuç döner */
function fakeCtx(results) {
  const calls = [];
  const from = (table) => {
    const b = new Proxy(
      {},
      {
        get(_, prop) {
          if (prop === 'then') {
            const r = results[table] ?? { data: [], count: 0, error: null };
            return (res, rej) => Promise.resolve(r).then(res, rej);
          }
          return (...args) => (calls.push([table, prop, ...args]), b);
        },
      },
    );
    return b;
  };
  return { calls, ctx: { supabase: { from }, org: { id: 'org-1' }, role: 'owner' } };
}

async function captureErrors(fn) {
  const lines = [];
  const original = console.error;
  console.error = (...args) => lines.push(args.join(' '));
  try {
    return { result: await fn().then((v) => ({ value: v }), (error) => ({ error })), lines };
  } finally {
    console.error = original;
  }
}

describe('RF-08 listCustomersV2 bölge hatası ve arşiv varsayılanı', () => {
  const region = { cityId: 6, districtId: 61 };
  const settings = { data: { agent_scope: 'all' }, error: null };

  test('beklenen eksik ilişki → kullanılamıyor + hata raporu', async () => {
    const { ctx } = fakeCtx({
      crm_settings: settings,
      customers: { data: null, count: null, error: { code: 'PGRST200', message: "Could not find a relationship between 'customers' and 'search_criteria' in the schema cache" } },
    });
    const { result, lines } = await captureErrors(() => listCustomersV2(ctx, { page: 1, region }));
    assert.equal(result.error, undefined);
    assert.equal(result.value.regionUnavailable, true);
    assert.deepEqual(result.value.rows, []);
    const logged = lines.map((l) => JSON.parse(l)).find((l) => l.source === 'customer-region-filter');
    assert.ok(logged, 'hata raporu yazılmalı');
    assert.match(logged.message, /PGRST200/);
  });

  test('beklenmeyen 42703 (müşteri sütunu) → gizlenmez: rapor + istisna', async () => {
    const { ctx } = fakeCtx({
      crm_settings: settings,
      customers: { data: null, count: null, error: { code: '42703', message: 'column customers.archived_att does not exist' } },
    });
    const { result, lines } = await captureErrors(() => listCustomersV2(ctx, { page: 1, region }));
    assert.ok(result.error, 'istisna atılmalı');
    assert.match(result.error.message, /Müşteriler yüklenemedi/);
    const logged = lines.map((l) => JSON.parse(l)).find((l) => l.source === 'customer-region-filter');
    assert.ok(logged, 'beklenmeyen hata da raporlanmalı');
    assert.match(logged.message, /42703/);
  });

  test('süzgeçsiz sorguda eski davranış: hata atılır (bölge raporu yazılmaz)', async () => {
    const { ctx } = fakeCtx({ crm_settings: settings, customers: { data: null, count: null, error: { code: '57014', message: 'timeout' } } });
    const { result, lines } = await captureErrors(() => listCustomersV2(ctx, { page: 1 }));
    assert.ok(result.error);
    assert.ok(!lines.some((l) => l.includes('customer-region-filter')));
  });

  test('bölge süzgecinde arşivli müşteriler varsayılan olarak dışarıda (liste varsayılanıyla aynı)', async () => {
    const { ctx, calls } = fakeCtx({ crm_settings: settings, customers: { data: [], count: 0, error: null } });
    const r = await listCustomersV2(ctx, { page: 1, region });
    assert.equal(r.regionUnavailable, false);
    const cust = calls.filter((c) => c[0] === 'customers');
    assert.ok(cust.some((c) => c[1] === 'is' && c[2] === 'archived_at' && c[3] === null), 'archived_at is null');
    assert.ok(cust.some((c) => c[1] === 'eq' && c[2] === 'bolge.konum.district_id' && c[3] === 61));
    const { ctx: ctx2, calls: calls2 } = fakeCtx({ crm_settings: settings, customers: { data: [], count: 0, error: null } });
    await listCustomersV2(ctx2, { page: 1, region, archived: true });
    assert.ok(calls2.some((c) => c[0] === 'customers' && c[1] === 'not' && c[2] === 'archived_at'), 'Arşiv görünümünde yalnız arşivliler');
  });
});

describe('RF-09 kriter okuma izni olmayan', () => {
  const sp = { il: '6', ilce: '61', mahalle: '6101' };
  test('izin yok → URL süzgeci yok sayılır', () => {
    assert.deepEqual(regionFromSearchParams(sp, false, TAX), {});
    assert.deepEqual(regionFromSearchParams(sp, false, null), {});
  });
  test('izin var ama taksonomi yok → süzgeç yok', () => {
    assert.deepEqual(regionFromSearchParams(sp, true, null), {});
  });
  test('izin var → doğrulanmış süzgeç', () => {
    assert.deepEqual(regionFromSearchParams(sp, true, TAX).region, { cityId: 6, districtId: 61, neighborhoodId: 6101 });
  });
});

describe('RF-10 sayfa bağlantıları', () => {
  const base = { q: 'ali', asama: 'prospect' };
  const region = { cityId: 6, districtId: 61, neighborhoodId: 6101 };
  test('2. sayfa bölge ve diğer parametreleri korur', () => {
    const u = new URL(customerListHref(base, region, 2), 'http://x');
    assert.equal(u.pathname, '/admin/musteriler');
    assert.equal(u.searchParams.get('il'), '6');
    assert.equal(u.searchParams.get('ilce'), '61');
    assert.equal(u.searchParams.get('mahalle'), '6101');
    assert.equal(u.searchParams.get('sayfa'), '2');
    assert.equal(u.searchParams.get('q'), 'ali');
    assert.equal(u.searchParams.get('asama'), 'prospect');
  });
  test('1. sayfada sayfa parametresi yok', () => {
    assert.equal(customerListHref({}, { cityId: 6 }, 1), '/admin/musteriler?il=6');
  });
  test('bölgesiz: kaldır bağlantısı diğer süzgeçleri korur', () => {
    assert.equal(customerListHref(base, undefined, 1), '/admin/musteriler?q=ali&asama=prospect');
    assert.equal(customerListHref({}, undefined, 1), '/admin/musteriler');
  });
});
