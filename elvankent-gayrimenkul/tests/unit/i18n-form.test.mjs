/** S3 · Formlar ve sayfalar iki dilde: iletiler sayfanın dilinde, talebin dili panelde Türkçe adıyla, yasal metin çevrilmez */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { DOGRULAMA } from '@/i18n/tr/ortak/dogrulama';
import { KRITER } from '@/i18n/tr/ortak/kriter';
import { KRITER_FORMU } from '@/i18n/tr/ortak/kriter-formu';
import { TALEP_DOGRULAMA } from '@/i18n/tr/ortak/talep';
import { ARAMA_TALEBI } from '@/i18n/tr/site/arama-talebi';
import { ICERIK } from '@/i18n/tr/site/icerik';
import { KURUMSAL } from '@/i18n/tr/site/kurumsal';
import { SAATLER } from '@/i18n/tr/site/saatler';
import { TALEP_FORMU } from '@/i18n/tr/site/talep-formu';
import { TALEP_SONUCU } from '@/i18n/tr/site/talep-sonucu';
import { leadDetailRows } from '@/lib/lead-details';
import { zodHatasi } from '@/lib/zod-tr';
import { PAGE_DEFINITIONS } from '@/modules/content/default-pages';
import { formatOpeningHours, WEEKDAY_LABELS } from '@/modules/content/hours';
import { makeCriteriaSchema, EMPTY_CRITERIA } from '@/modules/crm/criteria-schema';
import { makePublicLeadSchema } from '@/modules/crm/validation';

const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), 'utf8');
const en = (m) => ceviriciSunucu(m, 'en');
const TURKCE = /[çğıöşüÇĞİÖŞÜ]/;

describe('FRM-1 ileti dili', () => {
  test('İngilizce doğrulamada özel iletisi olan ve olmayan bütün alanlar İngilizce', () => {
    const s = makePublicLeadSchema(en(TALEP_DOGRULAMA));
    const hata = { error: zodHatasi(en(DOGRULAMA)) };
    for (const kind of ['contact', 'appointment', 'valuation', 'bilinmeyen']) {
      const r = s.safeParse({ kind, fullName: '', phone: 'x', email: 'x', message: '', appointmentDate: 'x', appointmentTime: 'x', valuationM2: 'abc', valuationAge: '900', kvkk: false }, hata);
      assert.ok(r.error.issues.length > 3);
      for (const i of r.error.issues) assert.doesNotMatch(i.message, TURKCE, `${kind} ${i.path}`);
    }
    const k = makeCriteriaSchema(en(KRITER)).safeParse({ ...EMPTY_CRITERIA, budget_min: 5, budget_max: 1, m2_min: Number.NaN }, hata);
    for (const i of k.error.issues) assert.doesNotMatch(i.message, TURKCE);
  });
  test('eylem dili proxy başlığından okur; sabit ileti yok; veritabanının Türkçe ipucu yalnız Türkçede', () => {
    const a = read('app/actions/public.ts');
    assert.match(a, /\(await headers\(\)\)\.get\(SITE_LOCALE_HEADER\)/);
    assert.doesNotMatch(a, /message: '/);
    assert.match(a, /locale === 'tr' && error\.hint/);
  });
  test('başarı iletilerinde süre sözü yok; adım ve kalın sözcük yer tutucuları iki dilde aynı sırada', () => {
    for (const k of Object.keys(TALEP_SONUCU.tr)) assert.doesNotMatch(en(TALEP_SONUCU)(k), /\b(minutes?|within|today|immediately)\b/i, k);
    for (const m of [KRITER_FORMU.tr.dokunma, en(KRITER_FORMU)('dokunma', { tercih: '{tercih}', zorunlu: '{zorunlu}' })]) assert.ok(m.indexOf('{tercih}') < m.indexOf('{zorunlu}') && m.includes('{tercih}'));
    const t = en(ARAMA_TALEBI);
    assert.ok(t('ulasim', { veya: t('veya') }).includes(` ${t('veya')} `));
  });
});

describe('FRM-2 KVKK ve yasal sayfalar', () => {
  test('onay kutusu iki dilde de yalnız okunduğunu bildirir; İngilizcesi resmî metnin Türkçe olduğunu söyler', () => {
    const tr = ceviriciSunucu(TALEP_FORMU, 'tr');
    assert.equal(tr('kvkkOkudum', { belge: tr('kvkkBelge') }), "Talebimin yanıtlanması amacıyla kişisel verilerimin işlenmesine ilişkin KVKK Aydınlatma Metni'ni okudum.");
    const t = en(TALEP_FORMU);
    const m = t('kvkkOkudum', { belge: t('kvkkBelge') });
    assert.match(m, /^I have read .*The official text is in Turkish\.$/);
    assert.doesNotMatch(m, /\b(consent|agree|accept|allow)\b/i);
  });
  test('yasal metin sözlüğe girmez; belge adları sayfa adlarıyla aynı', () => {
    for (const k of ['kvkk', 'privacy', 'cookies', 'terms']) {
      assert.equal(ICERIK.tr[`yasal.${k}`], PAGE_DEFINITIONS[k].title);
      assert.ok(!(`metin.${k}` in KURUMSAL.tr), k);
      assert.ok(PAGE_DEFINITIONS[k].legal);
    }
    assert.match(read('components/content/content-page.tsx'), /<div lang="tr">\{govde\}<\/div>/);
  });
});

describe('FRM-3 kurumsal şablon ve saatler', () => {
  const doldur = (metin, d) => metin.replace(/\{\{(\w+)\}\}/g, (x, k) => d[k] ?? x);
  test('hizmet bölgesi parçası iki dilde de metnin içindedir; çıkarılınca boş alan kalmaz', () => {
    for (const m of [KURUMSAL.tr, Object.fromEntries(Object.keys(KURUMSAL.tr).map((k) => [k, en(KURUMSAL)(k)]))]) {
      assert.ok(m['metin.about'].includes(m.bolgeParcasi));
      assert.doesNotMatch(doldur(m['metin.about'].replace(m.bolgeParcasi, ''), { sirket: 'Örnek' }), /[[\]{}]/);
      assert.doesNotMatch(doldur(m['metin.about'], { sirket: 'Örnek', hizmet_bolgesi: 'Etimesgut' }), /[[\]{}]/);
    }
    assert.equal(PAGE_DEFINITIONS.about.template, KURUMSAL.tr['metin.about']);
  });
  test('çalışma saatleri: dil verilmezse Türkçe', () => {
    const h = [{ days: ['mo', 'tu', 'we'], opens: '09:00', closes: '18:00' }, { days: ['sa', 'su'], opens: '10:00', closes: '14:00' }];
    assert.deepEqual(formatOpeningHours(h), ['Pzt–Çar 09:00–18:00', 'Cmt, Paz 10:00–14:00']);
    assert.deepEqual(formatOpeningHours(h, en(SAATLER)), ['Mon–Wed 09:00–18:00', 'Sat, Sun 10:00–14:00']);
    assert.deepEqual(WEEKDAY_LABELS, etiketHaritasi(SAATLER, 'gun'));
  });
});

describe('FRM-4 talebin dili', () => {
  test('panelde Türkçe adıyla görünür; eski, Türkçe ve bilinmeyen dilde satır yok', () => {
    assert.deepEqual(leadDetailRows({ locale: 'en' }), [['Ziyaretçinin dili', 'İngilizce']]);
    assert.deepEqual(leadDetailRows({ locale: 'en', valuation: { rooms: '3+1' } }), [['Ziyaretçinin dili', 'İngilizce'], ['Oda', '3+1']]);
    for (const d of [{}, { locale: 'tr' }, { locale: 'xx' }, { search_request: true }]) assert.deepEqual(leadDetailRows(d), []);
  });
});
