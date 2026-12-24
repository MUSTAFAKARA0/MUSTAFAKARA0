/**
 * Dil paketi P2: talepler ve satış ekranları. Veritabanındaki ad ve kod değişmez; yalnız ekrandaki karşılığı dile göredir.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { ASAMA } from '@/i18n/tr/panel/asama';
import { ATAMA } from '@/i18n/tr/panel/atama';
import { asamaAdi } from '@/lib/asama-adi';
import { leadDetailRows } from '@/lib/lead-details';
import { actorText, assignmentText } from '@/modules/crm/assignment';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const en = (m) => ceviriciSunucu(m, 'en');
const TURKCE = /[çğıöşüÇĞİÖŞÜ]/;

describe('I18N-P2 satış aşaması adı', () => {
  test('sözlükteki Türkçe adlar, veritabanının ofise yazdığı ilk adlarla aynıdır', () => {
    const sql = read('supabase/pending/20261215000001_sales_pipeline.sql');
    const govde = sql.slice(sql.indexOf("from (values ('new'"), sql.indexOf('as s(key, name, kind, ord)'));
    const hazir = Object.fromEntries([...govde.matchAll(/\('(\w+)', '([^']+)', '\w+', \d+\)/g)].map((m) => [`asama.${m[1]}`, m[2]]));
    assert.deepEqual(hazir, ASAMA.tr);
  });
  test('Türkçede her zaman kayıtlı ad; İngilizcede yalnız değiştirilmemiş hazır aşama çevrilir', () => {
    const s = (name, systemKey) => ({ name, systemKey });
    for (const x of [s('Yeni', 'new'), s('Sıcak talep', 'new'), s('Ekspertiz', null)]) assert.equal(asamaAdi(x), x.name);
    const t = en(ASAMA);
    assert.equal(asamaAdi(s('Yeni', 'new'), t), 'New');
    assert.equal(asamaAdi(s('Sıcak talep', 'new'), t), 'Sıcak talep', 'ofisin verdiği ad');
    assert.equal(asamaAdi(s('Yeni', null), t), 'Yeni', 'ofisin eklediği aşama');
    assert.equal(asamaAdi(s('Yeni', 'toString'), t), 'Yeni');
  });
});

describe('I18N-P2 talep ayrıntısı ve atama kaydı', () => {
  test('İngilizce ayrıntı satırları: etiket, değerleme durumu ve tarih; bilinmeyen durum aynen', () => {
    const d = { locale: 'en', valuation: { location: 'X', gross_m2: 90, rooms: '2+1', building_age: 4, condition: 'iyi' }, appointment_at: '2026-12-01T09:00:00Z', marketing_consent_requested: true };
    const rows = leadDetailRows(d, en);
    assert.equal(rows.length, leadDetailRows(d).length);
    assert.doesNotMatch(JSON.stringify(rows), TURKCE);
    assert.deepEqual(rows.find((r) => r[0] === 'Condition'), ['Condition', 'Well maintained']);
    assert.match(rows.find((r) => r[0] === 'Requested appointment')[1], /01\/12\/2026, 12:00/);
    for (const kod of ['bilinmeyen', 'toString']) assert.deepEqual(leadDetailRows({ valuation: { condition: kod } }, en), [['Condition', kod]]);
  });
  test('İngilizce atama kaydı', () => {
    const ad = (id) => ({ a: 'Deniz', b: 'Ada' })[id];
    const t = en(ATAMA);
    assert.equal(assignmentText({ action: 'initial', from: null, to: 'a', actor: 'user' }, ad, t), 'Lead assigned to: Deniz');
    assert.equal(assignmentText({ action: 'transfer', from: 'a', to: 'yok', actor: 'user' }, ad, t), 'Lead reassigned: Deniz → Former member');
    assert.equal(assignmentText({ action: 'unassign', from: 'b', to: null, actor: 'system' }, ad, t), 'Assignment removed: Ada');
    assert.deepEqual([actorText(null, 'system', ad, t), actorText('a', 'user', ad, t)], ['Done by: System', 'Done by: Deniz']);
  });
});

describe('I18N-P2 müşteriye giden hazır ileti', () => {
  test('WhatsApp iletisinin dili panel dilinden değil, talebin geldiği sayfadan gelir', () => {
    const s = read('src/app/admin/(panel)/talepler/[id]/page.tsx');
    assert.match(s, /const tIleti = ziyaretciDili === 'en' \? t : trCevirici\(TALEPLER\);/);
    assert.match(s, /whatsappHref\(customer\?\.phone, tIleti\('whatsappIletisi'/);
  });
});
