import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countActiveFilters } from '@/modules/properties/filters';

test('FS-U1 "Filtreler" rozeti: konum kaç düzey seçilirse seçilsin tek filtredir', () => {
  const say = (f, on) => countActiveFilters(f, on);
  assert.equal(say({}), 0);
  assert.equal(say({ city: 'ankara' }), 1);
  assert.equal(say({ city: 'ankara', district: 'etimesgut' }), 1);
  assert.equal(say({ city: 'ankara', district: 'etimesgut', neighborhood: 'elvan' }), 1);
  assert.equal(say({ city: 'ankara', district: 'etimesgut', listingType: 'sale', rooms: ['3+1'] }), 3);
  // Bölge sayfasında yol konumu taşır; sayılmaz
  assert.equal(say({ city: 'ankara', district: 'etimesgut' }, { city: 'ankara', district: 'etimesgut' }), 0);
  assert.equal(say({ city: 'ankara', district: 'etimesgut', neighborhood: 'elvan' }, { city: 'ankara', district: 'etimesgut' }), 1);
});
