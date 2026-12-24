/**
 * Dil paketi P5: Akıllı Sunum. Panel ekranları kullanıcının, sunum sayfası adresin (ziyaretçinin) dilindedir.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SITE_ISTEMCI_MODULLERI } from '@/i18n/istemci-moduller';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { DOGRULAMA } from '@/i18n/tr/ortak/dogrulama';
import { SUNUM } from '@/i18n/tr/site/sunum';
import { zodHatasi } from '@/lib/zod-tr';
import { makePresentationBody, presentationBody } from '@/modules/presentations/core';

const read = (f) => readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8');
const TURKCE = /[çğıöşüÇĞİÖŞÜ]/;
const PID = '11111111-1111-4111-8111-111111111111';
const randevu = { action: 'appointment', token: 'A'.repeat(43), requestId: PID, propertyId: null, fullName: 'Sentetik Kişi', phone: '0555 600 00 01', email: '', message: '', kvkk: true };
const ileti = (sema, dil, degisen) => sema.safeParse({ ...randevu, ...degisen }, { error: zodHatasi(ceviriciSunucu(DOGRULAMA, dil)) }).error?.issues[0].message;

describe('I18N-P5 randevu isteği iletileri', () => {
  const en = makePresentationBody(ceviriciSunucu(SUNUM, 'en'));
  test('aynı istekler reddedilir; ileti istenen dildedir', () => {
    for (const [degisen, tr, ing] of [
      [{ fullName: 'a' }, 'Adınızı ve soyadınızı yazın.', 'Enter your full name.'],
      [{ phone: '123' }, 'Geçerli bir telefon numarası yazın.', 'Enter a valid phone number.'],
      [{ phone: '', email: 'x' }, 'Geçerli bir e-posta yazın.', 'Enter a valid email address.'],
      [{ kvkk: false }, 'Devam etmek için KVKK aydınlatma metnini onaylayın.', 'To continue, please tick the box for the personal data protection notice (KVKK).'],
      [{ phone: '' }, 'Size ulaşabilmemiz için telefon veya e-posta girin.', 'Enter a phone number or an email address so that we can get back to you.'],
      [{ message: 'a'.repeat(1001) }, 'En fazla 1000 karakter girebilirsiniz.', undefined],
    ]) {
      assert.equal(ileti(presentationBody, 'tr', degisen), tr);
      const i = ileti(en, 'en', degisen);
      if (ing) assert.equal(i, ing);
      assert.doesNotMatch(i, TURKCE);
    }
    assert.ok(en.safeParse(randevu).success);
    assert.deepEqual(en.safeParse({ ...randevu, dil: 'en' }).data, presentationBody.safeParse(randevu).data, 'dil veritabanına giden alanlara karışmaz');
  });
});

describe('I18N-P5 kaynak sözleşmeleri', () => {
  const view = read('components/presentation/presentation-view.tsx');
  test('dil yalnız İngilizce sayfada, istek gövdesinde gider; uç nokta başka değeri Türkçe sayar', () => {
    assert.match(view, /JSON\.stringify\(locale === 'tr' \? body : \{ \.\.\.body, dil: locale \}\)/);
    assert.match(read('app/api/sunum/route.ts'), /\?\.dil === 'en' \? 'en' : 'tr';/);
  });
  test('ilan görüntüleme bildirimi İngilizce adreste de çalışır (/en/ilan/…)', () => {
    assert.match(view, /closest\(`a\[href\^="\$\{dilliYol\(locale, '\/ilan\/'\)\}"\]`\)/);
  });
  test('görünümün modülleri site listesinde ya da sunumun kendi sağlayıcısındadır; iki sayfa da onunla sarılıdır', () => {
    const verilen = new Set([...SITE_ISTEMCI_MODULLERI.map((m) => m.ad), SUNUM.ad]);
    assert.deepEqual([...view.matchAll(/from '@\/i18n\/tr\/([\w/-]+)'/g)].map((m) => m[1]).filter((ad) => !verilen.has(ad)), []);
    assert.match(read('components/presentation/sunum-sozluk.tsx'), /istemciSozlugu\(\[SUNUM\]\)/);
    for (const f of ['app/t/[tenant]/s/page.tsx', 'app/t/[tenant]/koleksiyon/[token]/page.tsx']) assert.match(read(f), /<SunumSozluk>\s*<PresentationView \/>/);
  });
});
