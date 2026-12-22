/**
 * İlan fiyatı olağan dışı değer uyarısı (src/components/admin/editor/price-check.ts). Uyarı engellemez: kayıt ve yayın kuralları
 * (propertyPatchSchema, publishChecklist) bu değerleri kabul etmeye devam eder (FYU-05).
 * Çalıştırma: npm run test:unit
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unusualPrice } from '@/components/admin/editor/price-check';
import { propertyPatchSchema, publishChecklist } from '@/modules/properties/admin';

const home = { price: 4_500_000, currency: 'TRY', listingType: 'sale', category: 'konut', grossM2: 145 };
const check = (patch) => unusualPrice({ ...home, ...patch });
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

describe('Olağan dışı fiyat uyarısı', () => {
  test('FYU-01 olağan fiyatlar uyarı almaz (konut, ticari, arsa; satılık ve kiralık; fiyat yok)', () => {
    assert.equal(check({}), null);
    assert.equal(check({ grossM2: null }), null);
    assert.equal(check({ price: 28_000_000, category: 'konut', grossM2: 380 }), null);
    assert.equal(check({ price: 24_000, listingType: 'rent', grossM2: 110 }), null);
    assert.equal(check({ price: 85_000, listingType: 'rent', category: 'ticari', grossM2: 400 }), null);
    assert.equal(check({ price: 950_000, category: 'arsa', grossM2: 4_800 }), null);
    assert.equal(check({ price: 220_000, currency: 'USD' }), null);
    assert.equal(check({ price: null }), null);
    assert.equal(check({ price: 0 }), null);
  });

  test('FYU-02 fazla ya da eksik bir sıfır: konutta m² fiyatından yakalanır', () => {
    assert.match(check({ price: 45_000_000 }), /145 m² için olağan dışı yüksek.*310\.345 ₺/);
    assert.match(check({ price: 450_000 }), /olağan dışı düşük/);
    assert.match(check({ price: 240_000, listingType: 'rent', grossM2: 110 }), /olağan dışı yüksek/);
    assert.match(check({ price: 2_400, listingType: 'rent', grossM2: 110 }), /olağan dışı düşük/);
  });

  test('FYU-03 toplam tutar aralığı: üç sıfır fazlası, kiralık ilana satış fiyatı, dövizde TL tutarı', () => {
    assert.match(check({ price: 45_000_000_000, grossM2: null }), /₺45\.000\.000\.000 bu tür bir ilan için olağan dışı yüksek/);
    assert.match(check({ price: 4_500_000, listingType: 'rent' }), /\/ ay bu tür bir ilan için olağan dışı yüksek/);
    assert.match(check({ price: 24_000 }), /olağan dışı düşük/); // satılık ilana kira tutarı
    assert.match(check({ price: 60_000_000, currency: 'EUR' }), /olağan dışı yüksek/);
    assert.match(check({ price: 9_000_000_000, category: undefined }), /olağan dışı yüksek/); // tip bilinmiyorsa en geniş aralık
  });

  test('FYU-04 önceki fiyata göre 5 kat ve üzeri sapma; olağan indirim ve zam uyarı almaz', () => {
    const land = { category: 'arsa', grossM2: null, previous: 4_500_000 };
    assert.match(check({ ...land, price: 45_000_000 }), /önceki fiyattan \(₺4\.500\.000\) çok yüksek/);
    assert.match(check({ ...land, price: 450_000 }), /önceki fiyattan \(₺4\.500\.000\) çok düşük/);
    assert.equal(check({ ...land, price: 3_200_000 }), null);
    assert.equal(check({ ...land, price: 9_000_000 }), null);
    assert.equal(check({ ...land, price: 45_000_000, previous: null }), null);
  });

  test('FYU-05 uyarı engellemez: şema ve yayın kontrolü uyarılan değeri kabul eder; bileşen yalnız metin gösterir', () => {
    const price = 45_000_000_000;
    assert.ok(check({ price }));
    assert.equal(propertyPatchSchema.safeParse({ price }).success, true);
    assert.equal(publishChecklist({ title: 'Geniş 3+1 daire', description: 'a'.repeat(60), price, city_id: 1, district_id: 1, readyPhotos: 1 }).price, true);
    const src = read('src/components/admin/editor/price-warning.tsx');
    assert.match(src, /role="status"/);
    assert.doesNotMatch(src, /disabled|onClick|<button|<Button/);
    for (const f of ['steps-main', 'steps-publish']) assert.match(read(`src/components/admin/editor/${f}.tsx`), /<PriceWarning /);
  });
});
