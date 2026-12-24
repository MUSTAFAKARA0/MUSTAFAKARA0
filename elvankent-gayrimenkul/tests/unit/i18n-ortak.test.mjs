/**
 * T2 · Ortak metin ve biçimleme iki dilde. Türkçe (dil verilmeden) bugünkü çıktı; İngilizce en-GB, para birimi ve tutar aynı.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { etiketHaritasi, etiketSecenekleri } from '@/i18n/cekirdek';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { BICIM } from '@/i18n/tr/ortak/bicim';
import { DOGRULAMA } from '@/i18n/tr/ortak/dogrulama';
import { ILETISIM } from '@/i18n/tr/ortak/iletisim';
import { KRITER } from '@/i18n/tr/ortak/kriter';
import { TALEP_DOGRULAMA } from '@/i18n/tr/ortak/talep';
import { CRM } from '@/i18n/tr/taksonomi/crm';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import { KATALOG } from '@/i18n/tr/taksonomi/katalog';
import { propertyWhatsappMessage } from '@/lib/contact-links';
import { showValue, validationMessageTr } from '@/lib/form-validation-tr';
import * as F from '@/lib/format';
import { zodHatasi } from '@/lib/zod-tr';
import { LEAD_STATUSES } from '@/modules/crm/constants';
import { criteriaSchema, EMPTY_CRITERIA, formatMoney, makeCriteriaSchema, makeRoomLabel, parseWholeNumber, rangeText } from '@/modules/crm/criteria-schema';
import { makePublicLeadSchema, publicLeadSchema } from '@/modules/crm/validation';
import { floorLabel, floorOptions, FLOOR_OPTIONS, LISTING_TYPE_LABELS } from '@/modules/properties/constants';
import { featureName, propertyTypeName } from '@/modules/properties/taxonomy-labels';

const en = (m) => ceviriciSunucu(m, 'en');
const tr = (m) => ceviriciSunucu(m, 'tr');
const TURKCE = /[çğıöşüÇĞİÖŞÜ]/;
const iletiler = (r) => r.error.issues.map((i) => i.message);

describe('ORT-1 biçimleme', () => {
  test('fiyat: para birimi ve tutar çevrilmez, yalnız yazım değişir', () => {
    assert.deepEqual(['TRY', 'USD', 'EUR'].map((c) => F.formatPrice(4500000, c)), ['₺4.500.000', '$4.500.000', '€4.500.000']);
    assert.deepEqual(['TRY', 'USD', 'EUR'].map((c) => F.formatPrice(4500000, c, 'en')), ['₺4,500,000', '$4,500,000', '€4,500,000']);
    assert.equal(formatMoney('1500000', 'TRY', 'en'), '₺1,500,000');
    assert.equal(formatMoney(25, 'GBP', 'en'), '£25');
  });
  test('kira ve fiyatsız ilan', () => {
    assert.equal(F.formatListingPrice(30000, 'TRY', 'rent'), '₺30.000 / ay');
    assert.equal(F.formatListingPrice(30000, 'TRY', 'rent', en(BICIM)), '₺30,000 / month');
    assert.equal(F.formatListingPrice(null, 'TRY', 'sale', en(BICIM)), 'Price on request');
  });
  test('sayı, alan, tarih, saat, telefon', () => {
    const f = F.formatlar(en(BICIM));
    const d = '2026-12-24T21:05:00Z'; // İstanbul: 25 Aralık 00.05
    assert.equal(f.formatArea(1250), '1,250 m²');
    assert.equal(f.formatBytes(1572864), '1.5 MB');
    assert.equal(f.formatDate(d), '25 December 2026');
    assert.equal(F.formatDate(d), '25 Aralık 2026');
    assert.equal(f.formatShortDate(d), '25/12/2026');
    assert.equal(f.formatTime(d), '00:05');
    assert.equal(f.formatPhoneDisplay('05321234567'), '+90 532 123 45 67');
    assert.equal(F.formatPhoneDisplay('05321234567'), '0 (532) 123 45 67');
  });
  test('oda bilgisi: Türkçede verideki yazım aynen, İngilizcede oda ve salon ayrı ve sayıya uygun', () => {
    const veri = ['1+0', '1+1', '3+1', '4+2', '2+0', '5+', '10+', 'Loft', '', null];
    assert.deepEqual(veri.map((v) => F.formatRooms(v)), [...veri.slice(0, 8), null, null]);
    assert.deepEqual(veri.map((v) => F.formatRooms(v, 'tam')), [...veri.slice(0, 8), null, null]);
    const f = F.formatlar(en(BICIM));
    assert.deepEqual(veri.map((v) => f.formatRooms(v)), ['Studio', '1 bed + 1 living', '3 bed + 1 living', '4 bed + 2 living', '2 bed', '5+ bed', '10+ bed', 'Loft', null, null]);
    assert.deepEqual(
      veri.map((v) => f.formatRooms(v, 'tam')),
      ['Studio', '1 bedroom + 1 living room', '3 bedrooms + 1 living room', '4 bedrooms + 2 living rooms', '2 bedrooms', '5+ bedrooms', '10+ bedrooms', 'Loft', null, null],
    );
  });
  test('göreli tarih çoğulu', () => {
    const now = new Date('2026-12-24T12:00:00Z');
    const once = (gun) => F.formatRelativeDate(new Date(now.getTime() - gun * 864e5), now, en(BICIM));
    assert.deepEqual([0, 1, 3, 7, 20, 30, 90].map(once), ['Today', 'Yesterday', '3 days ago', '1 week ago', '2 weeks ago', '1 month ago', '3 months ago']);
  });
  test('formatlar bütün format* işlevlerini kapsar ve Türkçede aynısını verir', () => {
    const adlar = Object.keys(F).filter((k) => /^format[A-Z]|^yesNo$/.test(k)).sort();
    assert.deepEqual(Object.keys(F.formatlar(tr(BICIM))).sort(), adlar);
    assert.equal(F.formatlar(tr(BICIM)).formatListingPrice(5000, 'TRY', 'rent'), F.formatListingPrice(5000, 'TRY', 'rent'));
  });
});

describe('ORT-2 etiketler', () => {
  test('kodlar iki dilde aynı ve aynı sırada; yalnız etiket değişir', () => {
    for (const [m, g] of [[ILAN, 'tur'], [ILAN, 'isitma'], [ILAN, 'tapu'], [ILAN, 'siralama'], [CRM, 'talepDurumu'], [KRITER, 'durum']]) {
      assert.deepEqual(etiketSecenekleri(m, g, en(m)).map((o) => o.value), etiketSecenekleri(m, g).map((o) => o.value), g);
      assert.notDeepEqual(etiketSecenekleri(m, g, en(m)), etiketSecenekleri(m, g), g);
    }
    assert.deepEqual(Object.keys(etiketHaritasi(CRM, 'talepDurumu', en(CRM))), LEAD_STATUSES);
    assert.deepEqual(LISTING_TYPE_LABELS, { sale: 'Satılık', rent: 'Kiralık' });
    assert.deepEqual(etiketHaritasi(ILAN, 'tur', en(ILAN)), { sale: 'For sale', rent: 'For rent' });
  });
  test('grup adı ön ek olarak karışmaz (kat ↔ katNo, katSuzgeci)', () => {
    assert.equal(FLOOR_OPTIONS.length, 50);
    assert.deepEqual(etiketSecenekleri(ILAN, 'katSuzgeci').map((o) => o.value), ['giris', 'ara', 'ust']);
  });
  test('kat', () => {
    assert.equal(floorLabel('5', 8), '5. kat / 8');
    assert.equal(floorLabel('5', 8, en(ILAN)), 'Floor 5 · 8-storey building');
    assert.equal(floorLabel('zemin', null, en(ILAN)), 'Ground floor');
    assert.ok(floorOptions(en(ILAN)).every((o) => !TURKCE.test(o.label)));
  });
  test('katalog: Türkçede hep veritabanındaki ad; İngilizcede çeviri, bilinmeyen kodda veritabanındaki ad', () => {
    assert.equal(propertyTypeName({ slug: 'daire', name: 'Daire (ofisin adı)' }, tr(KATALOG)), 'Daire (ofisin adı)');
    assert.equal(propertyTypeName({ slug: 'daire', name: 'Daire' }, en(KATALOG)), 'Apartment');
    assert.equal(featureName({ key: 'kapici', label: 'Kapıcı' }, en(KATALOG)), 'Caretaker');
    assert.equal(featureName({ key: 'sonradan_eklenen', label: 'Sauna' }, en(KATALOG)), 'Sauna');
  });
  test('katalog sözlüğü veritabanı referans verisiyle aynı', () => {
    const sql = ['20260922000004_reference_data', '20260926000009_v2_reference_data'].map((f) => readFileSync(new URL(`../../supabase/migrations/${f}.sql`, import.meta.url), 'utf8')).join('\n');
    const db = {};
    for (const [, ad, slug] of sql.matchAll(/^ {2}\('(?:konut|isyeri|arsa|diger)', '([^']+)', '([^']+)', \d+\)/gm)) db[`tip.${slug}`] = ad;
    for (const [, key, ad] of sql.matchAll(/^ {2}\('(\w+)', '([^']+)', '(?:ic|dis|muhit|ulasim)', \d+\)/gm)) db[`ozellik.${key}`] = ad;
    assert.equal(Object.keys(db).length, 60);
    assert.deepEqual({ ...KATALOG.tr }, db);
  });
});

describe('ORT-3 iletiler', () => {
  test('tarayıcı doğrulaması İngilizce', () => {
    const t = en(DOGRULAMA);
    const base = { tag: 'input', type: 'text', value: 'a', minLength: 3, maxLength: 5, min: '1', max: '9', title: '', customMessage: '' };
    for (const f of ['valueMissing', 'typeMismatch', 'tooShort', 'tooLong', 'patternMismatch', 'rangeUnderflow', 'rangeOverflow', 'stepMismatch', 'badInput', 'customError'])
      for (const type of ['text', 'email', 'url', 'number', 'checkbox', 'file']) {
        const s = validationMessageTr({ ...base, type, [f]: true }, t);
        assert.ok(s && !TURKCE.test(s), `${f}/${type}: ${s}`);
      }
    assert.equal(validationMessageTr({ ...base, tooShort: true, minLength: 1 }, t), 'Enter at least 1 character (currently 1).');
    assert.equal(validationMessageTr({ ...base, type: 'date', rangeUnderflow: true, min: '2026-12-31' }, t), 'Enter 31/12/2026 or later.');
    assert.equal(showValue('month', '2026-08', t), 'August 2026');
    assert.equal(showValue('week', '2026-W05', t), 'week 5 of 2026');
  });
  test('Zod: çağrı başına dil; süreç geneli Türkçe kalır', () => {
    const error = zodHatasi(en(DOGRULAMA));
    assert.deepEqual(iletiler(z.string().safeParse(undefined, { error })), ['This field is required.']);
    assert.deepEqual(iletiler(z.array(z.string()).min(2).safeParse([], { error })), ['The value in this field is not valid.']);
    assert.deepEqual(iletiler(z.string().safeParse(undefined)), ['Bu alan zorunludur.']);
  });
  test('talep ve kriter şemaları: aynı kural, başka dil', () => {
    const talep = { kind: 'appointment', fullName: 'a', phone: 'x', message: 'a'.repeat(3001), kvkk: false };
    const kriter = { ...EMPTY_CRITERIA, budget_min: 5, budget_max: 1, m2_min: 5, m2_max: 1, room_counts: [1] };
    for (const [trS, enS, veri] of [[publicLeadSchema, makePublicLeadSchema(en(TALEP_DOGRULAMA)), talep], [criteriaSchema, makeCriteriaSchema(en(KRITER)), kriter]]) {
      const [a, b] = [trS.safeParse(veri), enS.safeParse(veri)];
      assert.ok(b.error.issues.length >= 3);
      assert.deepEqual(b.error.issues.map((i) => i.path), a.error.issues.map((i) => i.path));
      for (const s of iletiler(b)) assert.ok(!TURKCE.test(s), s);
    }
  });
  test('kriter metni ve sayı girişi', () => {
    const f = (v) => formatMoney(v, 'TRY', 'en');
    const t = en(KRITER);
    assert.deepEqual([rangeText(1, 2, false, f, t), rangeText(1, null, false, f, t), rangeText(null, 2, false, f, t), rangeText(null, null, true, f, t)], ['₺1 – ₺2', 'from ₺1', 'up to ₺2', 'Any']);
    assert.deepEqual([0, 3, 10].map(makeRoomLabel(t, F.formatlar(en(BICIM)).formatRooms)), ['Studio', '3 bed + 1 living', '10+ bed']);
    assert.equal(parseWholeNumber('4,500,000', 'en'), 4500000);
    assert.equal(parseWholeNumber('4.500.000', 'en'), 4500000);
    for (const [s, l] of [['4,5', 'en'], ['4,5000', 'en'], ['4,500,000', 'tr']]) assert.ok(Number.isNaN(parseWholeNumber(s, l)), `${s} ${l}`);
  });
  test('WhatsApp iletisi: başlıktaki süslü parantez yer tutucu sayılmaz', () => {
    assert.equal(propertyWhatsappMessage('Ev {no}', 'A-1', 'https://ofis.test/ilan/x', en(ILETISIM)), 'Hello, I would like more information about the property "Ev {no}".\nListing no.: A-1\nhttps://ofis.test/ilan/x');
  });
});
