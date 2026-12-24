/** Konum arama ve uzak işaret kuralları (src/modules/properties/location-search.ts) + SearchSelect'in saf kuralları. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { MAX_ROWS, moveActive, visibleOptions } from '@/components/ui/search-select-logic';
import { PIN_WARNING, SEMT_GROUP, distanceKm, exactOption, filterOptions, matchLocations, neighborhoodOptions, pinDistanceWarning, placeKey } from '@/modules/properties/location-search';

const rows = [
  { id: 1, name: 'Elvan', kind: 'mahalle', aliases: [{ name: 'Elvankent' }] },
  { id: 2, name: 'Eryaman', kind: 'mahalle' },
  { id: 3, name: 'İstasyon', kind: 'mahalle' },
  { id: 4, name: 'Şeyh Şamil', kind: 'mahalle' },
  { id: 5, name: 'Yeni', kind: 'mahalle' },
  { id: 6, name: 'Yeni Mahalle', kind: 'mahalle' },
  { id: 7, name: 'Orta Köy', kind: 'koy' },
  { id: 8, name: 'Aşağı Yurtçu', kind: 'koy' },
  { id: 9, name: 'Yurtçu', kind: 'mahalle' },
  { id: 10, name: 'Bağlıca', kind: 'semt' },
];
const ids = (q, list = rows) => matchLocations(list, q).map((o) => o.value);
const opts = (...names) => names.map((label, i) => ({ value: i + 1, label }));

describe('konum araması', () => {
  test('KA-01 Türkçe harf, büyük-küçük harf, boşluk ve noktalama farkı sorun olmaz', () => {
    for (const q of ['istasyon', 'İSTASYON', 'ISTASYON', 'İstasyon', '  istasyon ']) assert.deepEqual(ids(q), [3], q);
    for (const q of ['seyh samil', 'ŞEYH ŞAMİL', 'şeyhşamil', 'seyh-samil', 'samil']) assert.deepEqual(ids(q), [4], q);
    for (const q of ['sincan', 'SİNCAN', 'SINCAN']) assert.deepEqual(filterOptions(opts('Çankaya', 'Sincan'), q).map((o) => o.label), ['Sincan'], q);
  });

  test('KA-02 sondaki Mah. / Mahallesi / Köyü iki yönde de atılır; ek yazılırken liste boşalmaz', () => {
    for (const q of ['İstasyon Mah.', 'istasyon mah', 'istasyon mahalle', 'İstasyon Mahallesi', 'istasyon m', 'istasyon mahal']) assert.deepEqual(ids(q), [3], q);
    assert.deepEqual(ids('aşağı yurtçu köyü'), [8]);
    assert.deepEqual(filterOptions(opts('Fatih Mah.', 'Fatih Sultan Mahallesi'), 'fatih mahallesi').map((o) => o.value), [1, 2]);
    assert.equal(placeKey('Aşağı Yurtçu Köyü'), 'asagi-yurtcu');
    assert.equal(placeKey('Ortaköy'), 'ortakoy');
    assert.equal(placeKey('Mahalle'), 'mahalle');
  });

  test('KA-03 adının parçası olan "Mahalle" ve "Köy" kaybolmaz', () => {
    assert.deepEqual(ids('yeni mahalle'), [6, 5]);
    assert.equal(ids('yenimahalle')[0], 6);
    for (const q of ['orta köy', 'ortaköy', 'orta k', 'orta']) assert.equal(ids(q)[0], 7, q);
  });

  test('KA-04 sıra: tam ad, baştan, kelime başından; kelime ortası eşleşmez', () => {
    assert.deepEqual(filterOptions(opts('Aşağı Yurt', 'Yurtçu', 'Yurt', 'Bayurt'), 'yurt').map((o) => o.label), ['Yurt', 'Yurtçu', 'Aşağı Yurt']);
    assert.deepEqual(ids('yurtçu'), [9, 8]);
    assert.deepEqual(ids('mah', [{ id: 1, name: 'Fatih Mahallesi' }]), []);
  });

  test('KA-05 boş sorgu bütün listeyi, eşleşmeyen ya da yalnız noktalama olan sorgu boş liste verir', () => {
    assert.equal(ids('').length, rows.length + 1);
    assert.equal(ids('   ').length, rows.length + 1);
    for (const q of ['zzz', '?', '.*']) assert.deepEqual(ids(q), [], q);
  });

  test('KA-06 semt mahalleyle karışmaz: ayrı başlıkta, bağlı resmî mahalleyle; seçilince mahallenin kimliği', () => {
    assert.deepEqual(matchLocations(rows, 'elvankent'), [{ value: 1, label: 'Elvankent (semt) → Elvan', search: 'Elvankent', group: SEMT_GROUP }]);
    assert.deepEqual(matchLocations(rows, 'elvan').map((o) => [o.label, o.group]), [['Elvan', undefined], ['Elvankent (semt) → Elvan', SEMT_GROUP]]);
    assert.deepEqual(matchLocations(rows, 'bağlıca').map((o) => [o.value, o.label, o.group]), [[10, 'Bağlıca (semt)', SEMT_GROUP]]);
    const groups = neighborhoodOptions(rows).map((o) => o.group ?? '');
    assert.deepEqual(groups, [...groups].sort(), 'semtler en sonda ve art arda');
  });

  test('KA-07 köy türü etikette görünür; tür ve semt bilgisi olmayan eski liste aynen çalışır', () => {
    assert.equal(matchLocations(rows, 'asagi')[0].label, 'Aşağı Yurtçu (köy)');
    const eski = [{ id: 1, name: 'Elvankent' }, { id: 2, name: 'Elvan' }];
    assert.deepEqual(neighborhoodOptions(eski), [{ value: 1, label: 'Elvankent', search: 'Elvankent' }, { value: 2, label: 'Elvan', search: 'Elvan' }]);
  });

  test('KA-08 tam yazılan ad tek kayda karşılık geliyorsa bulunur; yarım ya da iki anlamlı ad bulunmaz', () => {
    const o = neighborhoodOptions(rows);
    assert.equal(exactOption(o, 'istasyon mah.')?.value, 3);
    assert.equal(exactOption(o, 'Elvankent')?.value, 1);
    assert.equal(exactOption(o, 'ista'), undefined);
    assert.equal(exactOption(o, ''), undefined);
    assert.equal(exactOption(opts('Fatih', 'Fatih Köyü'), 'fatih'), undefined);
  });

  test('KA-10 aynı ilçede aynı adlı mahalle ve köy: yazılan tür belirler, yalın ad belirsizdir', () => {
    const o = neighborhoodOptions([
      { id: 1, name: 'Yazıbeydilli', kind: 'koy' }, { id: 2, name: 'Yazıbeydilli (Besni)' }, { id: 3, name: 'Ova', kind: 'koy' }, { id: 4, name: 'Dere' },
      { id: 5, name: 'Cumhuriyet (Besni)' }, { id: 6, name: 'Cumhuriyet (Şambayat)' }, { id: 7, name: 'Yeni' }, { id: 8, name: 'Yeni Mahalle' },
    ]);
    const bul = (q) => exactOption(o, q)?.value;
    assert.deepEqual(['Yazıbeydilli Mahallesi', 'yazıbeydilli mah.', 'Yazıbeydilli Köyü', 'Yazıbeydilli (Besni)', 'Yazıbeydilli'].map(bul), [2, 2, 1, 2, undefined]);
    // Yalnız köy varken "Mahallesi" yazan köye bağlanmaz; köy kaydı yoksa "Köyü" yazan mahalleyi bulur
    assert.deepEqual(['Ova Mahallesi', 'Ova', 'Dere Köyü'].map(bul), [undefined, 3, 4]);
    assert.deepEqual(['Cumhuriyet', 'Cumhuriyet Mah.', 'cumhuriyet (şambayat)'].map(bul), [undefined, undefined, 6]);
    assert.deepEqual(['Yeni Mahalle', 'Yeni', 'Yeni Mah.'].map(bul), [8, 7, 7]);
    // "Köy" adın parçasıysa: "Orta" ile "Orta Köy" karışmaz
    const k = neighborhoodOptions([{ id: 1, name: 'Orta' }, { id: 2, name: 'Orta Köy' }, { id: 3, name: 'Uzak Köy' }]);
    assert.deepEqual(['Orta', 'Orta Mah.', 'Orta Köy', 'Orta Köyü', 'Orta Köy Mah.', 'Uzak', 'Uzak Mahallesi'].map((q) => exactOption(k, q)?.value), [1, 1, 2, 2, 2, 3, undefined]);
  });

  test('KA-09 tarayıcıda çalışır: sunucuya özel içe aktarma yok', () => {
    for (const f of ['src/modules/properties/location-search.ts', 'src/components/ui/search-select-logic.ts', 'src/components/ui/search-select.tsx'])
      assert.doesNotMatch(readFileSync(f, 'utf8'), /server-only|taxonomy|supabase/, f);
  });
});

describe('seçim listesi', () => {
  test('SS-01 en çok 50 satır; toplam gerçek sayıdır', () => {
    const list = opts(...Array.from({ length: 675 }, (_, i) => `Mahalle ${i + 1}`));
    const v = visibleOptions(list, '');
    assert.equal(MAX_ROWS, 50);
    assert.deepEqual([v.rows.length, v.total], [50, 675]);
    assert.equal(visibleOptions(list, 'mahalle 675').rows[0].value, 675);
  });

  test('SS-02 başlıklar bölünmez, satır sırası bütün listeyle aynıdır', () => {
    const v = visibleOptions(neighborhoodOptions(rows), '');
    assert.deepEqual(v.sections.map((s) => [s.group, s.start]), [[undefined, 0], [SEMT_GROUP, 9]]);
    assert.deepEqual(v.sections.flatMap((s) => s.rows), v.rows);
  });

  test('SS-03 ok tuşları uçlarda döner, boş listede satır seçmez', () => {
    assert.deepEqual([moveActive(-1, 1, 3), moveActive(-1, -1, 3), moveActive(2, 1, 3), moveActive(0, -1, 3), moveActive(0, 1, 3)], [0, 2, 0, 2, 1]);
    assert.equal(moveActive(-1, 1, 0), -1);
  });
});

describe('uzak işaret uyarısı', () => {
  // Boylam 0, ekvatora yakın: 1 derece enlem ≈ 111,2 km
  const at = (km, extra = {}) => ({ latitude: km / 111.195, longitude: 0, ...extra });
  const A = at(0, { id: 1, name: 'A' });
  const B = at(30, { id: 2, name: 'B' });
  const warn = (pin, o = {}) => pinDistanceWarning({ pin, district: A, districts: [A, B], ...o });

  test('UI-01 uzaklık: Ankara–İstanbul ≈ 350 km; boş nokta null', () => {
    const km = distanceKm({ latitude: 39.9334, longitude: 32.8597 }, { latitude: 41.0082, longitude: 28.9784 });
    assert.ok(km > 345 && km < 355, String(km));
    assert.equal(distanceKm({ latitude: null, longitude: null }, A), null);
  });

  test('UI-02 yakın işaret ve komşusu belirgin yakın olmayan büyük ilçe uyarılmaz', () => {
    assert.deepEqual([PIN_WARNING.nearKm, PIN_WARNING.closerFactor, PIN_WARNING.farKm], [15, 2, 60]);
    assert.equal(warn(at(14.9)), null);
    assert.equal(warn(at(19)), null, '19 km; B 11 km: iki kat yakın değil');
    assert.equal(warn(at(-59)), null, 'öteki yön: komşu daha uzak');
    assert.equal(pinDistanceWarning({ pin: at(14), district: A, districts: [A, at(14, { id: 3 })] }), null, '15 km içinde komşu merkez sayılmaz');
  });

  test('UI-03 başka ilçe en az iki kat yakınsa ya da 60 km aşılırsa uyarır', () => {
    const w = warn(at(21));
    assert.equal(Math.round(w.km), 21);
    assert.match(w.message, /A ilçe merkezi, yaklaşık 21 km/);
    assert.ok(warn(at(-61)));
  });

  test('UI-04 mahallenin noktası varsa ölçü odur; yoksa ilçe merkezi', () => {
    assert.equal(warn(at(29), { neighborhood: at(28, { name: 'M' }) }), null);
    assert.equal(warn(at(-40)), null);
    assert.match(warn(at(-40), { neighborhood: at(28, { name: 'M' }) }).message, /M \(A\), yaklaşık 68 km/);
    assert.ok(warn(at(29), { neighborhood: { name: 'M', latitude: null, longitude: null } }));
  });

  test('UI-05 ilçe seçilmemişse, işaret ya da ilçe noktası yoksa uyarı yok', () => {
    assert.equal(warn({ latitude: null, longitude: null }), null);
    assert.equal(warn(at(100), { district: undefined }), null);
    assert.equal(warn(at(100), { district: { id: 1, name: 'A', latitude: null, longitude: null } }), null);
  });
});
