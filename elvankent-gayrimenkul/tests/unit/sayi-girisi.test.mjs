/**
 * SG-01 · Binlik ayraçlı sayı kutusu (src/lib/whole-digits.ts; number-input.tsx kullanır): yapıştırılan tutarın kuruşu tam sayıya eklenmez.
 * Çalıştırma: npm run test:unit
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wholeDigits } from '@/lib/whole-digits';

test('SG-01 sondaki kuruş atılır, binlik ayraçlar sayıyı değiştirmez', () => {
  for (const [metin, beklenen] of [
    ['4.250.000,00 TL', '4250000'],
    ['1.250,50', '1250'],
    ['1250,5', '1250'],
    ['₺ 4.250.000', '4250000'],
    ['4.250.000', '4250000'],
    ['4,250,000', '4250000'],
    ['0042', '42'],
    ['', ''],
  ]) assert.equal(wholeDigits(metin), beklenen, metin);
});

test('SG-02 tuşla yazılan virgül kutudaki sayıyı kısaltmaz', () => {
  assert.equal(wholeDigits('4.250.0,00', true), '4250000');
  assert.equal(wholeDigits('1.250,', true), '1250');
});
