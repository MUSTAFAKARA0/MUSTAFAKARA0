/**
 * Dil paketi S1: site çerçevesi ve ana sayfa. Dil seçici her üst çubuk düzeninde vardır; tek dilli sitede hiç çizilmez.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EN } from '@/i18n/en';
import { ANASAYFA } from '@/i18n/tr/site/anasayfa';
import { CERCEVE } from '@/i18n/tr/site/cerceve';
import { MENU } from '@/i18n/tr/site/menu';
import { UST_CUBUK } from '@/i18n/tr/site/ust-cubuk';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { sayidanSonra } from '@/lib/sayi-metni';
import { defaultFooterColumns, defaultNavigation } from '@/site-config/defaults';
import { mainNav } from '@/site-config/nav';

const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), 'utf8');

describe('I18N-C çerçeve', () => {
  test('sayısı ayrı biçimlenen cümlelerde sayı iki dilde de başta', () => {
    for (const [m, k] of [[ANASAYFA, 'yayindaIlan'], [UST_CUBUK, 'karsilastirmada'], [CERCEVE, 'ilanSayisi']])
      for (const v of [m.tr[k], EN[m.ad][k]]) for (const s of Object.values(v)) assert.match(s, /^\{n\} /, `${m.ad}:${k}`);
    assert.equal(sayidanSonra(ceviriciSunucu(CERCEVE, 'tr')('ilanSayisi', { n: '1.234' }), '1.234'), ' ilan');
    assert.equal(sayidanSonra(ceviriciSunucu(CERCEVE, 'en')('ilanSayisi', { n: '1' }), '1'), ' listing');
    assert.equal(sayidanSonra(ceviriciSunucu(CERCEVE, 'en')('ilanSayisi', { n: '1,234' }), '1,234'), ' listings');
  });

  test('menü: dil verilmezse Türkçe, adresler iki dilde aynı; panelin başlangıç menüsü hep Türkçe', () => {
    const [tr, en] = [mainNav(true), mainNav(true, ceviriciSunucu(MENU, 'en'))];
    assert.deepEqual(tr.map((i) => i.label), ['Satılık', 'Kiralık', 'Bölgeler', 'Hizmetler', 'Rehber', 'Hakkımızda', 'İletişim']);
    assert.equal(en[0].label, 'For sale');
    assert.deepEqual(en.map((i) => i.href), tr.map((i) => i.href));
    assert.equal(defaultNavigation()[0].label, 'Satılık');
    assert.equal(defaultFooterColumns()[0].links[0].label, 'Satılık daire');
  });

  test('dil seçici her üst çubuk deseninde hem çubukta hem menünün başında; tek dilli sitede çizilmez', () => {
    const parts = read('components/patterns/header/parts.tsx');
    assert.match(parts, /dil: \([^)]*\) => \(cokDilli \? <DilSecici [^>]*yer="cubuk"[^>]*\/> : null\)/);
    assert.match(parts, /dilSecici=\{cokDilli \? <DilSecici [^>]*yer="menu"[^>]*\/> : null\}/);
    for (const f of ['structured', 'utility', 'search-bar', 'transparent']) assert.match(read(`components/patterns/header/${f}.tsx`), /\{m\.dil\('(lg|xl)'\)\}/, f);
    // Satır içi menülü desende menü, seçici ve menü düğmesi aynı eşikte (1280 px) yer değiştirir
    for (const f of ['structured', 'utility']) {
      const s = read(`components/patterns/header/${f}.tsx`);
      assert.ok(s.includes('genis={m.genis}') && s.includes("m.dil('xl')") && s.includes('m.menu({ genis: m.genis })'), f);
    }
  });

  test('saydam desende menü düğmesinin görünürlüğü çevrilen aria-label metnine bağlı kalmaz', () => {
    assert.ok(read('components/patterns/header/transparent.tsx').includes('m.menu({ hepAcik: m.genis })'));
  });

  test('arama çubuklu üst menünün formu dil önekini korur', () => {
    assert.ok(read('components/patterns/header/search-bar.tsx').includes("action={dilliYol(t.locale, '/ilanlar')}"));
  });
});
