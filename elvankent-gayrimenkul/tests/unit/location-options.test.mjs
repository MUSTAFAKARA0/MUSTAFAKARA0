/** Site filtresinin konum seçenekleri: aynı adlı ilçeler karışmaz, seçim ve etiketler il ile birlikte çözülür. */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { cityChoices, districtChoices, districtLabel, locationNames, neighborhoodChoices, neighborhoodsOf, pickDistrict, selectedDistrict } from '@/components/search/location-options';
import { exactOption, filterOptions } from '@/modules/properties/location-search';

const d = (citySlug, slug, name, count) => ({ citySlug, slug, name, count });
const n = (citySlug, districtSlug, slug, name, count = 1) => ({ citySlug, districtSlug, slug, name, count });
const options = {
  cities: [{ slug: 'ankara', name: 'Ankara' }, { slug: 'bolu', name: 'Bolu' }, { slug: 'usak', name: 'Uşak' }],
  districts: [d('ankara', 'etimesgut', 'Etimesgut', 9), d('bolu', 'merkez', 'Merkez', 4), d('usak', 'merkez', 'Merkez', 3)],
  neighborhoods: [n('ankara', 'etimesgut', 'eryaman', 'Eryaman'), n('bolu', 'merkez', 'fatih', 'Fatih', 2), n('usak', 'merkez', 'fatih', 'Fatih', 1), n('usak', 'merkez', 'kemaloz', 'Kemalöz')],
};
const [etimesgut, bolu, usak] = options.districts;

describe('site filtresi · konum', () => {
  test('SF-01 mahalleler il + ilçe ile süzülür', () => {
    assert.deepEqual(neighborhoodsOf(options, bolu).map((x) => x.slug), ['fatih']);
    assert.deepEqual(neighborhoodChoices(options, usak), [{ value: 'fatih', label: 'Fatih (1)', search: 'Fatih' }, { value: 'kemaloz', label: 'Kemalöz (1)', search: 'Kemalöz' }]);
    assert.deepEqual(neighborhoodChoices(options, undefined), []);
  });

  test('SF-02 seçili ilçe il ile çözülür; il yoksa yalnız tek ildeki ad', () => {
    assert.equal(selectedDistrict(options, { city: 'usak', district: 'merkez' }), usak);
    assert.equal(selectedDistrict(options, { city: '', district: 'etimesgut' }), etimesgut);
    for (const v of [{ district: 'merkez' }, { city: 'ankara', district: 'merkez' }, { city: 'bolu' }, {}]) assert.equal(selectedDistrict(options, v), undefined);
  });

  test('SF-03 seçilen seçenek doğru ili yazar, mahalleyi sıfırlar; kaldırınca verilen il kalır', () => {
    assert.deepEqual(pickDistrict(options, 'usak/merkez', ''), { city: 'usak', district: 'merkez', neighborhood: '' });
    assert.deepEqual(pickDistrict(options, 'bolu/merkez', 'usak'), { city: 'bolu', district: 'merkez', neighborhood: '' });
    assert.deepEqual(pickDistrict(options, null, 'usak'), { city: 'usak', district: '', neighborhood: '' });
  });

  test('SF-04 seçenek anahtarları benzersiz; aynı adlılar il adıyla ayrılır ve aranır, tek olan eskisi gibi yazılır', () => {
    const list = districtChoices(options);
    assert.equal(new Set(list.map((o) => o.value)).size, 3);
    assert.deepEqual(list.map((o) => o.label), ['Etimesgut (9)', 'Merkez, Bolu (4)', 'Merkez, Uşak (3)']);
    assert.deepEqual(filterOptions(list, 'merkez usak').map((o) => o.value), ['usak/merkez']);
    assert.equal(filterOptions(list, 'merkez').length, 2);
    assert.equal(exactOption(list, 'merkez'), undefined, 'belirsiz ad kendiliğinden seçilmez');
    assert.equal(exactOption(list, 'ETİMESGUT').value, 'ankara/etimesgut');
    assert.deepEqual(districtChoices(options, 'bolu').map((o) => o.value), ['bolu/merkez']);
    assert.deepEqual(cityChoices(options)[2], { value: 'usak', label: 'Uşak' });
  });

  test('SF-05 etkin süzgeç adları: doğru il, ofisin ilanı olmayan yerde boş', () => {
    assert.deepEqual(locationNames(options, { city: 'usak', district: 'merkez', neighborhood: 'kemaloz' }), { district: 'Merkez, Uşak', neighborhood: 'Kemalöz' });
    assert.deepEqual(locationNames(options, { district: 'merkez' }), { district: 'Merkez', neighborhood: undefined });
    assert.deepEqual(locationNames(options, { city: 'bolu', district: 'merkez', neighborhood: 'kemaloz' }).neighborhood, undefined);
    assert.deepEqual(locationNames(options, { district: 'yok' }), { district: undefined, neighborhood: undefined });
    assert.equal(districtLabel(options, etimesgut), 'Etimesgut');
  });
});
