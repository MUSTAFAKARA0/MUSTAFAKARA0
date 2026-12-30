/** Karşılaştırma tablosu: vurgu kuralı ve isteğe bağlı bilgi satırları */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { bestIndex, COMPARE_ROWS } from '@/modules/properties/compare';

const row = (label) => COMPARE_ROWS.find((r) => r.label === label);
const item = (x = {}) => ({ category: 'konut', listingType: 'sale', currency: 'TRY', price: 2_000_000, grossM2: 100, energyClass: null, occupancyPermit: null, shareStatus: null, ...x });

describe('ilan karşılaştırma', () => {
  test('KRS-01 aynı para birimi ve türde en düşük fiyat vurgulanır', () => {
    const items = [item(), item({ price: 1_500_000 })];
    assert.equal(bestIndex(items, row('Fiyat')), 1);
    assert.equal(bestIndex(items, row('m² fiyatı')), 1);
  });

  test('KRS-02 para birimi farklıysa fiyat ve m² fiyatı vurgulanmaz; alan vurgulanır', () => {
    const items = [item(), item({ price: 100_000, currency: 'USD', grossM2: 120 })];
    assert.equal(bestIndex(items, row('Fiyat')), null);
    assert.equal(bestIndex(items, row('m² fiyatı')), null);
    assert.equal(bestIndex(items, row('Brüt alan')), 1);
  });

  test('KRS-03 satılık ile kiralık yan yana gelince fiyat vurgulanmaz', () => {
    const items = [item(), item({ price: 1_900_000 }), item({ price: 25_000, listingType: 'rent' })];
    assert.equal(bestIndex(items, row('Fiyat')), null);
    assert.equal(bestIndex(items, row('m² fiyatı')), null);
  });

  test('KRS-04 enerji, iskân ve hisse yalnız dolu ve türüne uygunsa yazılır', () => {
    const home = item({ energyClass: 'B', occupancyPermit: 'basvuruldu', shareStatus: 'tam' });
    assert.deepEqual(['Enerji kimlik sınıfı', 'İskân', 'Hisse durumu'].map((l) => row(l).value(home)), ['B', 'Başvuruldu', null]);
    assert.equal(row('Hisse durumu').value(item({ category: 'arsa', shareStatus: 'hisseli', shareNumerator: 1, shareDenominator: 2 })), 'Hisseli (1/2)');
    assert.deepEqual(['Enerji kimlik sınıfı', 'İskân', 'Hisse durumu'].map((l) => row(l).value(item())), [null, null, null]);
  });
});
