/**
 * Dil paketi P4: ilan listesi ve ilan düzenleyicisinin saf işlevleri. Dil verilmezse Türkçe; İngilizcede Türkçe metin kalmaz.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { BICIM } from '@/i18n/tr/ortak/bicim';
import { FOTOGRAF_HATASI } from '@/i18n/tr/panel/fotograf-hatasi';
import { ILAN_DOGRULAMA } from '@/i18n/tr/panel/ilan-dogrulama';
import { ILAN_DUZENLEYICI } from '@/i18n/tr/panel/ilan-duzenleyici';
import { SITE_ADRESI } from '@/i18n/tr/panel/site-adresi';
import { unusualPrice } from '@/components/admin/editor/price-check';
import { fotografHatasi } from '@/modules/media/hata-metni';
import { makeLocationSchema, makePropertyPatchSchema, propertyPatchSchema, publishChecks, PUBLISH_CHECKS, seoChecklist } from '@/modules/properties/admin';
import { officeSiteHost, presentationAddressMissing, qrAddressMissing } from '@/modules/properties/site-links';

const en = (m) => ceviriciSunucu(m, 'en');
const tr = (m) => ceviriciSunucu(m, 'tr');
const TURKCE = /[çğıöşüÇĞİÖŞÜ]/;

describe('I18N-P4 fotoğraf kaydındaki hata nedeni', () => {
  test('kayıtlı Türkçe neden İngilizce panelde çevrilir, sayılar korunur; Türkçede aynen kalır', () => {
    const t = en(FOTOGRAF_HATASI);
    for (const [k, metin] of Object.entries(FOTOGRAF_HATASI.tr)) {
      const kayitli = metin.replace('{en}', '120').replace('{boy}', '80').replace('{enAz}', '600').replace('{boyAz}', '400');
      assert.equal(fotografHatasi(kayitli, tr(FOTOGRAF_HATASI)), kayitli, k);
      assert.doesNotMatch(fotografHatasi(kayitli, t), TURKCE, k);
    }
    assert.equal(fotografHatasi('Görsel çok küçük (120×80). En az 600×400 piksel olmalı.', t), 'The image is too small (120×80). It must be at least 600×400 pixels.');
  });
  test('tanınmayan (eski) neden olduğu gibi gösterilir', () => {
    assert.equal(fotografHatasi('eski bir ileti', en(FOTOGRAF_HATASI)), 'eski bir ileti');
  });
});

describe('I18N-P4 ilan şeması ve kontrol listeleri', () => {
  const bozuk = { title: 'ab', price: -1, gross_m2: 0, room_count: 51, bathroom_count: 1.5, complex_name: 'x'.repeat(121), listing_type: 'x', property_type_id: 0, floor: 'x', floor_area_ratio: 101, slug: 'A b' };
  const iletiler = (s) => Object.fromEntries(s.safeParse(bozuk).error.issues.map((i) => [i.path[0], i.message]));
  test('alan iletileri istenen dilde; aynı alanlar reddedilir', () => {
    const [a, b] = [iletiler(propertyPatchSchema), iletiler(makePropertyPatchSchema(en(ILAN_DOGRULAMA)))];
    assert.deepEqual(Object.keys(b), Object.keys(a));
    assert.equal(a.room_count, 'Oda sayısı en fazla 50 olabilir.');
    assert.equal(b.room_count, 'Number of bedrooms must be no more than 50.');
    for (const [k, v] of Object.entries(b)) assert.doesNotMatch(v, TURKCE, k);
    assert.equal(makeLocationSchema(en(ILAN_DOGRULAMA)).safeParse({ address: null, latitude: 1, longitude: null }).error.issues[0].message, 'The map location is incomplete.');
  });
  test('yayın ve SEO listeleri: aynı maddeler, aynı sonuç', () => {
    assert.deepEqual(publishChecks(en(ILAN_DOGRULAMA)).map((c) => c.key), PUBLISH_CHECKS.map((c) => c.key));
    const p = { title: 'x', seo_title: null, seo_description: null, description: 'a', slug: 'a', readyPhotos: 1, missingAlt: 1, hasLocation: true };
    const [a, b] = [seoChecklist(p), seoChecklist(p, en(ILAN_DOGRULAMA))];
    assert.deepEqual(b.map((c) => c.ok), a.map((c) => c.ok));
    for (const c of [...b, ...publishChecks(en(ILAN_DOGRULAMA))]) assert.doesNotMatch(`${c.label} ${c.hint ?? ''}`, TURKCE);
  });
});

describe('I18N-P4 fiyat uyarısı ve site adresi', () => {
  test('uyarı eşiği dile bağlı değildir; tutar İngiliz biçiminde yazılır', () => {
    const cift = [en(ILAN_DUZENLEYICI), en(BICIM)];
    const ev = { price: 45_000_000, currency: 'TRY', listingType: 'sale', category: 'konut', grossM2: 145 };
    assert.equal(unusualPrice(ev, cift), '₺45,000,000 looks unusually high for 145 m² (about ₺310,345 per m²).');
    assert.equal(unusualPrice({ ...ev, price: 4_500_000 }, cift), null);
    assert.equal(unusualPrice({ ...ev, category: 'arsa', price: 450_000, previous: 4_500_000 }, cift), '₺450,000 is much lower than the previous price (₺4,500,000).');
  });
  test('adres eksikken gösterilen nedenler', () => {
    const t = en(SITE_ADRESI);
    for (const v of [officeSiteHost(null, t), ...[true, false].flatMap((x) => [qrAddressMissing(x, t), presentationAddressMissing(x, t)])]) assert.doesNotMatch(v, TURKCE);
    assert.equal(officeSiteHost('https://ofis.example', t), 'ofis.example');
  });
});
