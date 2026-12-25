/** İlana isteğe bağlı bilgiler: satırlar, türe göre alanlar, yayından önceki tek liste. Ekran: tests/e2e/listing-details.spec.ts */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { propertyPatchSchema } from '@/modules/properties/admin';
import { EXTRA_FIELDS, extraRows, hasExtra, LISTING_EXTRA_COLUMNS } from '@/modules/properties/listing-extras';
import { missingInfo, missingInfoText } from '@/modules/properties/missing-info';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const NONE = { energyClass: null, occupancyPermit: null, hasEncumbrance: null, toiletCount: null, shareStatus: null, shareNumerator: null, shareDenominator: null, cropInfo: null, transitDistanceM: null };
const FULL = { energyClass: 'B', occupancyPermit: 'basvuruldu', hasEncumbrance: false, toiletCount: 2, shareStatus: 'hisseli', shareNumerator: 120, shareDenominator: 2400, cropInfo: 'Zeytin', transitDistanceM: 350 };
const flat = (p) => Object.values(extraRows(p)).flat().filter(([, v]) => v);

describe('isteğe bağlı ilan bilgileri', () => {
  test('LE-01 boş alan satır olmaz; dolu alan türüne göre çıkar', () => {
    for (const category of ['konut', 'ticari', 'arsa', 'diger']) assert.deepEqual(flat({ category, ...NONE }), [], category);
    assert.deepEqual(Object.fromEntries(flat({ category: 'konut', ...FULL })), {
      'Enerji kimlik sınıfı': 'B', 'İskân (yapı kullanma izni)': 'Başvuruldu', Tuvalet: '2', 'İpotek ya da haciz': 'Yok', 'Durağa mesafe': 'Yaklaşık 350 m',
    });
    assert.deepEqual(Object.fromEntries(flat({ category: 'arsa', ...FULL })), {
      'Hisse durumu': 'Hisseli (120/2.400)', 'Ekili / dikili ürün': 'Zeytin', 'İpotek ya da haciz': 'Yok', 'Durağa mesafe': 'Yaklaşık 350 m',
    });
    assert.deepEqual(Object.keys(Object.fromEntries(flat({ category: 'diger', ...FULL }))), ['Enerji kimlik sınıfı', 'İskân (yapı kullanma izni)', 'İpotek ya da haciz', 'Durağa mesafe']);
    // "Yok" ve sıfır, boş değildir
    const zero = Object.fromEntries(flat({ category: 'konut', ...NONE, energyClass: 'yok', toiletCount: 0, transitDistanceM: 0 }));
    assert.deepEqual(zero, { 'Enerji kimlik sınıfı': 'Belge yok', Tuvalet: 'Yok', 'Durağa mesafe': 'Durağın yanında' });
  });

  test('LE-02 tutarsız ya da yarım pay / payda gösterilmez', () => {
    const share = (n, d, s = 'hisseli') => Object.fromEntries(flat({ category: 'arsa', ...NONE, shareStatus: s, shareNumerator: n, shareDenominator: d }))['Hisse durumu'];
    assert.equal(share(null, null), 'Hisseli');
    assert.equal(share(5, null), 'Hisseli');
    assert.equal(share(5, 3), 'Hisseli');
    assert.equal(share(1, 2), 'Hisseli (1/2)');
    assert.equal(share(1, 2, 'tam'), 'Tam');
  });

  test('LE-03 tek liste: tür için boş kalan her bilgi bir kez; dolu olan ve ilgisiz olan yazılmaz', () => {
    const row = { category: 'konut', gross_m2: null, net_m2: 90, block_no: ' ', parcel_no: '4' };
    const labels = (x, o) => missingInfo({ ...row, ...x }, o).map((m) => m.label);
    // Geçiş uygulanmamış: yeni alanlar sorulmaz
    assert.deepEqual(labels({}, { license: true }), ['brüt alan', 'ada no']);
    const empty = Object.fromEntries(LISTING_EXTRA_COLUMNS.map((c) => [c, null]));
    assert.deepEqual(labels(empty, { license: false }), ['brüt alan', 'ada no', 'enerji kimlik sınıfı', 'iskân durumu', 'tuvalet sayısı', 'ipotek ya da haciz (var / yok)', 'durağa mesafe', 'yetki belgesi no (ofis bilgisi)']);
    assert.deepEqual(labels({ ...empty, category: 'arsa', gross_m2: 500, net_m2: null }, { license: true }), ['ada no', 'hisse durumu', 'ekili / dikili ürün', 'ipotek ya da haciz (var / yok)', 'durağa mesafe']);
    assert.deepEqual(labels({ ...empty, category: 'arsa', gross_m2: 500, share_status: 'hisseli', share_numerator: 3, share_denominator: 2, crop_info: 'Yok', has_encumbrance: true, transit_distance_m: 0, block_no: '1' }, { license: true }), ['pay ve payda']);
    assert.deepEqual(labels({ ...empty, gross_m2: 100, block_no: '1', energy_class: 'yok', occupancy_permit: 'yok', toilet_count: 0, has_encumbrance: false, transit_distance_m: 10 }, { license: true }), []);
    assert.equal(missingInfoText([{ label: 'brüt alan' }, { label: 'ada no' }]), 'Brüt alan, ada no');
  });

  test('LE-04 uyarı yasal zorunluluk iddiası kurmaz', () => {
    for (const f of ['src/components/admin/editor/area-warning.tsx', 'src/components/admin/editor/property-editor.tsx', 'src/components/admin/listings/listings-table.tsx', 'src/modules/properties/missing-info.ts']) {
      assert.doesNotMatch(read(f), /zorunlu|yasal|yönetmelik|gösterilmelidir|mevzuat/i, f);
    }
  });

  test('LE-05 sınırlar ve alan listesi panelde, şemada ve geçişte aynı', () => {
    const ok = { energy_class: 'A', occupancy_permit: 'var', has_encumbrance: true, toilet_count: 20, share_status: 'tam', share_numerator: null, share_denominator: null, crop_info: ' Buğday <b> ', transit_distance_m: 100000 };
    assert.equal(propertyPatchSchema.parse(ok).crop_info, 'Buğday b');
    for (const bad of [{ energy_class: 'H' }, { occupancy_permit: 'belki' }, { toilet_count: 21 }, { share_numerator: 0 }, { crop_info: 'x'.repeat(81) }, { transit_distance_m: -1 }, { closed_on: '2026-01-01' }]) assert.equal(propertyPatchSchema.safeParse(bad).success, false, JSON.stringify(bad));
    const sql = read('supabase/pending/20270620000001_listing_fields.sql');
    for (const c of LISTING_EXTRA_COLUMNS) assert.match(sql, new RegExp(`add column if not exists ${c} `), c);
    assert.deepEqual([...new Set(Object.values(EXTRA_FIELDS).flat())].sort(), ['cropInfo', 'encumbrance', 'energy', 'occupancy', 'share', 'toilet', 'transit'].sort());
    assert.ok(hasExtra('arsa', 'share') && !hasExtra('konut', 'share') && !hasExtra('arsa', 'energy'));
  });

  test('LE-06 broşür, dışa aktarma ve teslim paketi aynı listeyi kullanır', () => {
    assert.match(read('src/app/admin/(print)/ilanlar/[id]/brosur/page.tsx'), /extraRows\(p\)/);
    assert.match(read('src/components/property/property-facts.tsx'), /extraRows\(p\)/);
    for (const f of ['src/app/api/admin/export/[entity]/route.ts', 'scripts/ofis-teslim.mjs']) assert.match(read(f), /LISTING_EXTRA_EXPORT/, f);
  });
});
