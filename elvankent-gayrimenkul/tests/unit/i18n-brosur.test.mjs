/**
 * Broşürün dili: seçim yalnız panel dili (PANEL_DIL) ya da ofis sitesinin İngilizcesi açıkken vardır; kapalıyken belge ve araç
 * çubuğu Türkçedir. İlanın İngilizcesi yoksa Türkçe metin kısa notla basılır.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { trCevirici } from '@/i18n/cekirdek';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { BICIM } from '@/i18n/tr/ortak/bicim';
import { BROSUR_METNI } from '@/i18n/tr/panel/brosur-metni';
import { ILAN_ALANLARI } from '@/i18n/tr/site/ilan-alanlari';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import { formatlar } from '@/lib/format';
import { DEED_STATUS_OPTIONS, HEATING_OPTIONS, PARKING_OPTIONS } from '@/modules/properties/constants';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const sayfa = read('src/app/admin/(print)/ilanlar/[id]/brosur/page.tsx');
const cubuk = read('src/app/admin/(print)/ilanlar/[id]/brosur/print-toolbar.tsx');

describe('I18N-BR broşür dili', () => {
  test('kapalıyken ?dil yok sayılır ve seçim çizilmez; açıkken varsayılan yine Türkçe', () => {
    assert.match(sayfa, /const secilebilir = siteIngilizce \|\| panelDiliAcik\(\);/);
    assert.match(sayfa, /const dil: Locale = secilebilir && dilMi\(istenen\) \? istenen : 'tr';/);
    assert.match(sayfa, /<PrintToolbar backHref=\{[^}]*\}\?adim=yayin`\} \{\.\.\.\(secilebilir && \{ diller: LOCALES, dil \}\)\} \/>/);
    assert.match(cubuk, /\{diller && \(\s*<nav aria-label=\{t\('brosurDili'\)\}/);
    assert.match(cubuk, /className="min-h-11"[\s\S]*DIL_ADLARI\[d\]\.ad/);
  });
  test('ilanın İngilizcesi yoksa Türkçe metin, lang="tr" ve not; QR yalnız İngilizcesi açık sitede /en adresine gider', () => {
    assert.match(sayfa, /const metinDili = dil === 'tr' \|\| ceviri \? undefined : 'tr';/);
    assert.match(sayfa, /\{metinDili && <p[^>]*>\{b\('metinTurkce'\)\}<\/p>\}/);
    assert.match(sayfa, /dildekiYol\(siteIngilizce \? dil : 'tr', `\/ilan\/\$\{p\.slug\}\?kaynak=qr`\)/);
    assert.equal(ceviriciSunucu(BROSUR_METNI, 'en')('metinTurkce'), 'The title and description of this listing are in Turkish.');
  });
  test('Türkçe belge bugünkü metin: alan adları, tutar ve uyarı', () => {
    const [b, alan, f] = [trCevirici(BROSUR_METNI), trCevirici(ILAN_ALANLARI), formatlar(trCevirici(BICIM))];
    assert.deepEqual(['brutAlan', 'netAlan', 'oda', 'kat', 'binaYasi', 'sifir', 'isitma', 'otopark', 'tapu', 'aidat'].map((k) => alan(k)), ['Brüt alan', 'Net alan', 'Oda', 'Kat', 'Bina yaşı', 'Sıfır', 'Isıtma', 'Otopark', 'Tapu', 'Aidat']);
    assert.equal(alan('tutar', { tutar: f.formatNumber(1500) }), '1.500 ₺');
    assert.equal(f.formatRooms('3+1'), '3+1');
    assert.equal(b('ilanNo', { no: 'A-1' }), 'İlan no A-1');
    assert.match(b('uyari', { tarih: 'X' }), /^Bu broşürdeki bilgiler .* teyit edilmelidir\. Hazırlanma tarihi: X\.$/);
  });
  test('İngilizce belgede seçenek etiketleri de İngilizce', () => {
    const t = ceviriciSunucu(ILAN, 'en');
    for (const [grup, liste] of [['isitma', HEATING_OPTIONS], ['otopark', PARKING_OPTIONS], ['tapu', DEED_STATUS_OPTIONS]]) for (const o of liste) assert.doesNotMatch(t(`${grup}.${o.value}`), /[çğıöşüÇĞİÖŞÜ]/, o.value);
  });
});
