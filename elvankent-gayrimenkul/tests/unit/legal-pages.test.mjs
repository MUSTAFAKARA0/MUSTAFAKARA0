/**
 * Yasal sayfalar: boş yerler ve ofis onayı.
 *
 *  YM-02  boş yer bulunur: girilmemiş ayar ve köşeli parantez; bağlantı metni ve sayı dipnotu boş yer değildir
 *  YM-03  ziyaretçi köşeli parantez ve iç not görmez
 *  YM-05  onay ofisin beyanıdır: panelde ve sitede "hukuk danışmanı onayladı" izlenimi yoktur; sunucu boş yerle onay almaz
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { openBlanks, visitorText } from '../../src/modules/content/blanks.ts';
import { PAGE_DEFINITIONS, PAGE_KEYS } from '../../src/modules/content/default-pages.ts';

const root = new URL('../../', import.meta.url).pathname;
const read = (p) => readFileSync(root + p, 'utf8');
const DOLU = { sirket: 'Deneme Emlak', unvan: 'Deneme Emlak Ltd.', adres: 'Örnek Sk. 1, Ankara', eposta: 'bilgi@example.test', telefon: '0312 000 00 00', hizmet_bolgesi: 'Ankara' };
const BOS = { sirket: 'Deneme Emlak', unvan: null, adres: '', eposta: null };

describe('YM yasal sayfalar', () => {
  test('YM-02 boş yerler', () => {
    assert.deepEqual(openBlanks('A {{sirket}} {{ adres }} {{eposta}} {{adres}} [2 yıl] [KVKK](/kvkk) [1] [2 yıl]', BOS), ['Adres (şirket ayarları)', 'E-posta (şirket ayarları)', '[2 yıl]']);
    assert.deepEqual(openBlanks('Tamam {{sirket}} [KVKK](/kvkk)', DOLU), []);
    assert.deepEqual(openBlanks(PAGE_DEFINITIONS.kvkk.template, DOLU), ['[2 yıl]', '[10 yıl]', '[90 gün]']);
    assert.deepEqual(openBlanks(PAGE_DEFINITIONS.terms.template, DOLU), ['[İL]']);
    for (const k of ['privacy', 'cookies']) assert.deepEqual(openBlanks(PAGE_DEFINITIONS[k].template, DOLU), [], k);
    assert.deepEqual(openBlanks('Eski metin. [HUKUK DANIŞMANI TARAFINDAN DOĞRULANMALIDIR]', DOLU), ['[HUKUK DANIŞMANI TARAFINDAN DOĞRULANMALIDIR]'], 'eski not silinmeden onay yok');
  });

  test('YM-03 ziyaretçi parantez görmez', () => {
    for (const k of PAGE_KEYS) for (const v of [DOLU, BOS]) {
      const t = visitorText(PAGE_DEFINITIONS[k].template, v, PAGE_DEFINITIONS[k].legal);
      assert.doesNotMatch(t.replace(/\[[^\]]+\]\([^)]+\)/g, ''), /[[\]]|\{\{|HUKUK DANIŞMANI/, k);
    }
    assert.equal(visitorText('Süre [2 yıl] olur. [HUKUK DANIŞMANI TARAFINDAN DOĞRULANMALIDIR: tarih]', DOLU, true), 'Süre (henüz belirlenmedi) olur.');
    assert.equal(visitorText('{{adres}} · {{eposta}} · [KVKK](/kvkk)', BOS, true), '(adres henüz eklenmedi) · (e-posta henüz eklenmedi) · [KVKK](/kvkk)');
    assert.equal(visitorText('Ofisin kendi [notu] kalır', DOLU, false), 'Ofisin kendi [notu] kalır');
    // Hazır metinlerde iç not hiç yok
    assert.doesNotMatch(read('src/modules/content/default-pages.ts'), /HUKUK DANIŞMANI|hukuk danışman/);
  });

  test('YM-05 onay beyanı', () => {
    const editor = read('src/components/admin/content/page-editor.tsx');
    assert.match(editor, /label="Metni okudum, ofisimin bilgilerine göre düzelttim ve yayımlanmasını onaylıyorum"/);
    assert.match(editor, /disabled=\{blanks\.length > 0 && !reviewed\}/);
    for (const f of globSync('src/**/*.{ts,tsx}', { cwd: root }).filter((x) => /content|icerikler/.test(x))) assert.doesNotMatch(read(f), /hukuk(?:i)? danışman|hukukçu|Hukuken incelendi/i, f);
    const eylem = read('src/app/actions/admin-content.ts');
    const govde = eylem.slice(eylem.indexOf('export async function savePage')).split('\n}\n')[0];
    assert.ok(govde.indexOf('openBlanks(input.body') > 0 && govde.indexOf('openBlanks(input.body') < govde.indexOf('.upsert('), 'yazmadan önce denetlenir');
    assert.match(govde, /legal_reviewed: approved/);
    assert.match(read('src/modules/content/queries.ts'), /!row\?\.legal_reviewed \|\| openBlanks\(source, values\)\.length > 0/);
  });

});
