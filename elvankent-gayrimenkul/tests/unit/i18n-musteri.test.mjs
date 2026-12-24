/**
 * Dil paketi P3: müşteriler, arama kriterleri ve KARAYS Match. Kriter formu ile eşleşme ekranı iki dilde aynı adları kullanır;
 * veritabanıyla karşılaştırılan onay metni çevrilmez.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { KRITER_FORMU } from '@/i18n/tr/ortak/kriter-formu';
import { ESLESMELER } from '@/i18n/tr/panel/eslesmeler';
import { ESLESME_ISARETI } from '@/i18n/tr/panel/eslesme-isareti';
import { MUSTERI_EYLEM } from '@/i18n/tr/panel/musteri-eylem';
import { MUSTERI_FORMU } from '@/i18n/tr/panel/musteri-formu';
import { PURGE_CONFIRMATION } from '@/modules/crm/constants';
import { MATCH_TAB_LABELS, MATCH_TABS } from '@/modules/crm/match-events';

for (const dil of ['tr', 'en']) {
  const t = (m) => ceviriciSunucu(m, dil);
  test(`I18N-M ${dil}: koşul adları kriter formuyla, işaret adı eşleşme durumuyla aynı`, () => {
    assert.equal(t(ESLESMELER)('kosul.category'), t(KRITER_FORMU)('tur'));
    assert.equal(t(ESLESMELER)('kosul.property_type'), t(KRITER_FORMU)('altTur'));
    assert.equal(t(ESLESMELER)('durum.dismissed'), t(ESLESME_ISARETI)('ilgisiz'));
  });
  test(`I18N-M ${dil}: kalıcı silmede yazılacak metin çevrilmez`, () => {
    for (const s of [t(MUSTERI_FORMU)('onaylamakIcin', { metin: PURGE_CONFIRMATION }), t(MUSTERI_EYLEM)('onayYazin', { metin: PURGE_CONFIRMATION })]) assert.match(s, /"KALICI SIL"/);
  });
}
test('I18N-M eşleşme sekmeleri: her sekmenin adı ve boş metni var, Türkçesi değişmedi', () => {
  assert.deepEqual(MATCH_TAB_LABELS, { new: 'Yeni', forwarded: 'İletildi', dismissed: 'İlgisiz', stale: 'Pasif' });
  for (const s of MATCH_TABS) for (const g of ['durum', 'bos']) assert.ok(ceviriciSunucu(ESLESMELER, 'en')(`${g}.${s}`), s);
});
