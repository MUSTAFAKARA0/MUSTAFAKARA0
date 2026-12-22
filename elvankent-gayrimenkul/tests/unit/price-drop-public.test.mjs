/**
 * "Fiyat düştü" / "Önceki fiyat" yalnız ziyaretçinin gördüğü bir fiyat düştüyse gösterilir. Akış denemesinde (22.12.2026) taslakta
 * 45.000.000.000 yazılıp 4.500.000'e düzeltilen ilan, ilk yayınında "Fiyat düştü · Önceki fiyat 45.000.000.000 ₺" gösteriyordu.
 * Ayrıca önceki fiyat ve m² fiyatı ilanın para birimiyle yazılır (dövizli ilanda ₺ yazıyordu).
 * Çalıştırma: npm run test:unit
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hasPublicPriceDrop } from '@/modules/properties/price-drop';

const NOW = Date.parse('2026-12-22T12:00:00Z');
const drop = ({ price = 4_500_000, previous = 45_000_000, ...row } = {}) =>
  hasPublicPriceDrop({ status: 'published', published_at: '2026-12-20T10:00:00Z', price_dropped_at: '2026-12-21T10:00:00Z', ...row }, price, previous, NOW);

describe('Fiyat düştü yalnız yayındaki düşüşte', () => {
  test('FDY-01 yayından sonraki düşüş gösterilir', () => assert.equal(drop({}), true));
  test('FDY-02 ilk yayından önceki (taslaktaki) düzeltme gösterilmez', () => {
    assert.equal(drop({ price_dropped_at: '2026-12-20T09:59:59Z' }), false);
    // PostgREST saat dilimi ve mikrosaniye biçimi: metin değil zaman karşılaştırılır
    assert.equal(drop({ published_at: '2026-12-20T10:00:00.5+00:00', price_dropped_at: '2026-12-20T12:59:00.123456+03:00' }), false);
    assert.equal(drop({ published_at: null }), false);
  });
  test('FDY-03 var olan kurallar aynı: süresi geçen, artan, yayında olmayan', () => {
    assert.equal(drop({ published_at: '2026-01-01T00:00:00Z', price_dropped_at: '2026-02-01T00:00:00Z' }), false);
    assert.equal(drop({ price: 46_000_000 }), false);
    assert.equal(drop({ status: 'sold' }), false);
  });
  test('FDY-03b kart ve ayrıntı aynı kuralı kullanır', () => {
    assert.match(readFileSync(new URL('../../src/modules/properties/queries.ts', import.meta.url), 'utf8'), /hasPriceDrop: hasPublicPriceDrop\(row, price, pricePrevious, now\)/);
  });
  test('FDY-04 önceki fiyat ve m² fiyatı ilanın para birimiyle yazılır', () => {
    for (const f of ['property/property-detail-view', 'patterns/property-detail/parts', 'property/compare-view']) {
      const src = readFileSync(new URL(`../../src/components/${f}.tsx`, import.meta.url), 'utf8');
      assert.match(src, /formatPrice\(Math\.round\(p\.price \/ p\.grossM2\), p\.currency\)/, f);
      assert.doesNotMatch(src, /formatNumber\((?:p\.pricePrevious|Math\.round\(p\.price)/, f);
    }
  });
});
