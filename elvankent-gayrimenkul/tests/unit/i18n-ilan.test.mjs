/** S2 · Arama ve ilan metinleri iki dilde: Türkçe varsayılan bugünkü çıktı, İngilizcede Türkçe kalıntı yok; adres ve kodlar aynı */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { createElement } from 'react';
import { emptySuggestions } from '@/components/common/empty-state-copy';
import { buildDetailSections } from '@/components/property/detail-nav-logic';
import { FLAG_KEYS } from '@/components/search/filter-state';
import { priceRangeLabel } from '@/components/search/filter-labels';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { ARAMA } from '@/i18n/tr/site/arama';
import { BOS_DURUM } from '@/i18n/tr/site/bos-durum';
import { ILAN_DETAY } from '@/i18n/tr/site/ilan-detay';
import { ILAN_KARTI } from '@/i18n/tr/site/ilan-karti';
import { ILAN_YOLU } from '@/i18n/tr/site/ilan-yolu';
import { KATALOG } from '@/i18n/tr/taksonomi/katalog';
import { vurgula } from '@/i18n/vurgula';

// next/headers vb. düz Node'da uzantısız çözülmez (i18n-rota testiyle aynı yöntem)
register('data:text/javascript,' + encodeURIComponent(`export const resolve = (s, c, n) => n(/^next\\/(server|headers|navigation|cache)$/.test(s) ? s + '.js' : s, c)`));
const { toCard } = await import('@/modules/properties/queries');
const { resolveListingRoute, tipListeAdi } = await import('@/modules/properties/routes');

const en = (m) => ceviriciSunucu(m, 'en');
const tr = (m) => ceviriciSunucu(m, 'tr');
const TURKCE = /[çğıöşüÇĞİÖŞÜ]/;
const alan = 'Çankaya ve Ankara genelinde';

describe('ILN-1 liste başlıkları', () => {
  test('Türkçe varsayılan: bugünkü başlık ve hizmet bölgeli açıklama', async () => {
    const r = await resolveListingRoute('satilik', alan);
    assert.deepEqual([r.heading, r.label], ['Satılık gayrimenkuller', 'Satılık']);
    assert.equal(r.description, `${alan} satılık daire, villa, müstakil ev, ticari gayrimenkul ve arsa ilanları.`);
    assert.equal((await resolveListingRoute('konut', null)).description, 'satılık ve kiralık konut ilanları.');
  });
  test('İngilizce: yol ve ön ayar aynı, metinde Türkçe (hizmet bölgesi dahil) yok', async () => {
    for (const slug of ['ilanlar', 'satilik', 'kiralik', 'konut', 'ticari', 'arsa', 'diger']) {
      const [a, b] = [await resolveListingRoute(slug, alan), await resolveListingRoute(slug, alan, en(ILAN_YOLU))];
      assert.deepEqual([b.path, b.preset, b.kind], [a.path, a.preset, a.kind]);
      assert.doesNotMatch(`${b.heading} ${b.label} ${b.description}`, TURKCE, slug);
      assert.match(b.description, /^[A-Z].*\.$/, slug);
    }
  });
  test('emlak tipi: Türkçede veritabanındaki ad, İngilizcede çoğul; katalogdaki her tipin çoğulu var; bilinmeyen tipte veritabanındaki ad', () => {
    assert.equal(tipListeAdi({ slug: 'daire', name: 'Daire (ofisin adı)' }, tr(ILAN_YOLU)), 'daire (ofisin adı)');
    assert.equal(tipListeAdi({ slug: 'daire', name: 'Daire' }, en(ILAN_YOLU)), 'Apartments');
    assert.equal(tipListeAdi({ slug: 'yeni-tip', name: 'Bungalov' }, en(ILAN_YOLU)), 'Bungalov');
    const kodlar = (m, on) => Object.keys(m.tr).filter((k) => k.startsWith(on)).map((k) => k.slice(on.length)).sort();
    assert.deepEqual(kodlar(ILAN_YOLU, 'cogul.'), kodlar(KATALOG, 'tip.'));
  });
});

describe('ILN-2 arama ve boş durum', () => {
  test('fiyat aralığı', () => {
    const t = en(ARAMA);
    assert.deepEqual([priceRangeLabel(1000, 2000, t), priceRangeLabel(1000, undefined, t), priceRangeLabel(undefined, 5000, t), priceRangeLabel(undefined, undefined, t)], ['₺1,000 – ₺2,000', 'From ₺1,000', 'Up to ₺5,000', undefined]);
  });
  test('her süzgeç bayrağının etiketi var', () => assert.deepEqual(Object.keys(etiketHaritasi(ARAMA, 'bayrak')), [...FLAG_KEYS]));
  test('öneriler aynı sırada, İngilizce', () => {
    const q = { q: 'x', minPrice: 1, rooms: ['3+1'] };
    assert.equal(emptySuggestions(q, en(BOS_DURUM)).length, emptySuggestions(q).length);
    for (const s of emptySuggestions(q, en(BOS_DURUM))) assert.doesNotMatch(s, TURKCE);
  });
  test('İngilizce boş durumda da yanıt ya da bildirim vaadi yok', () => {
    for (const s of Object.keys(BOS_DURUM.tr)) assert.doesNotMatch(en(BOS_DURUM)(s), /\b(hours?|minutes?|we will|we'll|notify|call you back|immediately)\b/i, s);
  });
});

describe('ILN-3 ilan', () => {
  test('bölüm gezintisi: kimlikler aynı, adlar çevrilir', () => {
    const p = { description: true, features: true, map: true, similar: true };
    assert.deepEqual(buildDetailSections(p, en(ILAN_DETAY)).map((x) => x.id), buildDetailSections(p).map((x) => x.id));
    assert.deepEqual(buildDetailSections(p, en(ILAN_DETAY)).map((x) => x.label), ['Summary', 'Description', 'Details', 'Amenities', 'Location', 'Similar']);
  });
  test('kart kısa özellikleri koddur; her kodun etiketi iki dilde var', () => {
    const row = { in_complex: true, credit_eligible: true, listing_type: 'sale', is_furnished: true, has_elevator: true, parking: 'kapali', investment_suitable: true };
    assert.deepEqual(toCard(row).highlights, ['complex', 'credit', 'furnished']);
    assert.deepEqual(toCard({ ...row, in_complex: false, listing_type: 'rent', is_furnished: false }).highlights, ['elevator', 'parking', 'investment']);
    for (const h of ['complex', 'credit', 'furnished', 'elevator', 'parking', 'investment']) assert.doesNotMatch(en(ILAN_KARTI)(`vurgu.${h}`), TURKCE);
  });
  test('vurgula: değer cümlenin neresindeyse orada biçimlenir; metin değişmez', () => {
    const duz = (n) => (typeof n === 'string' ? n : [n.props.children].flat().map(duz).join(''));
    for (const m of [tr(ILAN_DETAY), en(ILAN_DETAY)]) assert.equal(duz(vurgula(m('ilanNo', { no: 'EKG-1' }), 'EKG-1', createElement('strong', null, 'EKG-1'))), m('ilanNo', { no: 'EKG-1' }));
    assert.equal(vurgula('metin', 'yok', null), 'metin');
  });
});
