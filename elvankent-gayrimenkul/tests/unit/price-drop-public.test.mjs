/**
 * "Fiyat düştü" / "Önceki fiyat" yalnız ziyaretçinin gördüğü bir fiyat düştüyse gösterilir. Akış denemesinde (22.12.2026) taslakta
 * 45.000.000.000 yazılıp 4.500.000'e düzeltilen ilan, ilk yayınında "Fiyat düştü · Önceki fiyat 45.000.000.000 ₺" gösteriyordu.
 * Ayrıca m² fiyatı ilanın para birimiyle yazılır (dövizli ilanda ₺ yazıyordu).
 * Çalıştırma: npm run test:unit
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hasPublicPriceDrop, needsDropCurrency } from '@/modules/properties/price-drop';

const NOW = Date.parse('2026-12-22T12:00:00Z');
const ROW = { status: 'published', price: '4500000.00', price_previous: 45_000_000, currency: 'TRY', published_at: '2026-12-20T10:00:00Z', price_dropped_at: '2026-12-21T10:00:00Z' };
const drop = (row = {}) => hasPublicPriceDrop({ ...ROW, ...row }, NOW);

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
    assert.equal(drop({ price: 0 }), false, '0: "Fiyat için arayın"');
  });
  test('FDY-03b kart, ayrıntı ve "Fiyatı düşenler" süzgeci aynı kuralı kullanır', () => {
    const src = readFileSync(new URL('../../src/modules/properties/queries.ts', import.meta.url), 'utf8');
    assert.match(src, /hasPriceDrop: hasPublicPriceDrop\(row, now\)/);
    // Süzgecin ürettiği istek davranışla da sınanır: high-volume.test.mjs YH-3
    assert.match(src, /const drop = f\.priceDrop \? await publicPriceDrops\(orgId\) : null;/);
    assert.match(src, /if \(drop\) \{[\s\S]{0,700}query\.in\('id', drop\.ids\.slice\(/);
    assert.match(src, /const ids = rows\.filter\(\(r\) => hasPublicPriceDrop\(r, now\)\)/);
  });
  test('FDY-03c dövizli ilanda düşüş gösterilmez (önceki fiyatın para birimi bilinmiyor)', () => {
    assert.equal(drop({ currency: 'USD', price: 100_000, price_previous: 4_250_000 }), false);
  });
  test('FDY-05 dövizli ilanda düşüş, yalnız önceki fiyatın para birimi kayıtlı ve aynıysa gösterilir', () => {
    const usd = { currency: 'USD', price: 95_000, price_previous: 100_000 };
    assert.equal(drop({ ...usd, price_previous_currency: 'USD' }), true);
    for (const c of [undefined, null, 'TRY', 'EUR']) assert.equal(drop({ ...usd, price_previous_currency: c }), false, String(c));
    assert.equal(drop({ price_previous_currency: 'USD' }), false, 'TL ilanda da farklı birim karşılaştırılmaz');
    assert.equal(drop({ price_previous_currency: 'TRY' }), true);
    assert.equal(drop({ ...usd, price_previous_currency: 'USD', status: 'sold' }), false);
  });
  test('FDY-06 para birimi yalnız gereken satır için ayrıca okunur; kart sorgusu bekleyen sütunu İSTEMEZ (uygulanmamış şema)', () => {
    const usd = { ...ROW, currency: 'USD', price: 95_000, price_previous: 100_000 };
    assert.equal(needsDropCurrency(usd, NOW), true);
    assert.equal(needsDropCurrency(ROW, NOW), false, 'TL ilan ek sorgu açmaz');
    assert.equal(needsDropCurrency({ ...usd, price_dropped_at: null }, NOW), false);
    assert.equal(needsDropCurrency({ ...usd, price_previous_currency: 'USD' }, NOW), false);
    const src = readFileSync(new URL('../../src/modules/properties/queries.ts', import.meta.url), 'utf8');
    const card = src.slice(src.indexOf('const CARD_SELECT'), src.indexOf("].join(', ')"));
    assert.doesNotMatch(card, /price_previous_currency/);
    assert.equal(src.match(/toCard\(r, now\)/g).length, src.match(/withDropCurrency\(orgId, \(data \?\? \[\]\) as unknown as CardRow\[\], now\)/g).length, 'her kart listesi');
  });
  test('FDY-04 önceki fiyat ve m² fiyatı ilanın para birimiyle yazılır', () => {
    for (const f of ['components/property/property-detail-view.tsx', 'components/patterns/property-detail/parts.tsx', 'modules/properties/compare.ts']) {
      const src = readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8');
      assert.match(src, /formatPrice\(Math\.round\(p\.price \/ p\.grossM2\), p\.currency\)/, f);
      assert.doesNotMatch(src, /formatNumber\((?:p\.pricePrevious|Math\.round\(p\.price)/, f);
    }
  });
});
