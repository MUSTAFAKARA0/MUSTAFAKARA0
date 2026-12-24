import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initialMapCity } from '../../src/modules/properties/map-city.ts';

const adana = { id: 2, slug: 'adana' };
const ankara = { id: 1, slug: 'ankara' };

test('harita ili: eşleşen il seçilir', () => {
  assert.equal(initialMapCity([adana, ankara], (c) => c.id === 1), ankara);
});
test('harita ili: tek il yüklüyse o ortalanır', () => {
  assert.equal(initialMapCity([ankara], () => false), ankara);
});
test('harita ili: çok il varken eşleşme yoksa listenin ilki (Adana) seçilmez', () => {
  assert.equal(initialMapCity([adana, ankara], () => false), undefined);
});
