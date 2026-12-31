/**
 * Yasal sayfalar: "yalnız site ve ilan" kipinin metni, boş yerler ve ofis onayı.
 *
 *  YM-01  kipin metinleri form, talep / randevu / değerleme kaydı ve sayaç anlatmaz; gerçekte olanı anlatır. Kipsiz metin eskisi gibidir
 *  YM-02  boş yer bulunur: girilmemiş ayar ve köşeli parantez; bağlantı metni ve sayı dipnotu boş yer değildir
 *  YM-03  ziyaretçi köşeli parantez ve iç not görmez
 *  YM-04  kaydedilmiş metin kiple uyuşmuyorsa panel bilir
 *  YM-05  onay ofisin beyanıdır: panelde ve sitede "hukuk danışmanı onayladı" izlenimi yoktur; sunucu boş yerle onay almaz
 *  YM-07  canlıya çıkış denetimi onaylı metindeki boş yeri de bildirir
 *  YM-08  hazır metin, imzalanmamış aktarım sözleşmesine dayanıldığını söylemez; yurt dışına aktarımı söyler
 *  YM-09  gizlilik metni, iki kipte de, basılınca Google Haritalar'a gidildiğini söyler
 *  YM-10  hazır metin ile kod aynı şeyi söyler: künye, silme, sayılan veriler, favoriler, panel tercihi, IP özeti
 *  YM-11  gizlilik metninin "Üçüncü taraf hizmetler" listesi, iki kipte de, basınca yüklenen video ve sanal turu anlatır
 *  YM-12  KVKK ve çerez metinleri, iki kipte de, açılan video ve sanal turda karşı siteye ulaşan bilgiyi ve onun çerezlerini söyler
 *  YM-06  kip kesin okunmadıysa geniş metin seçilir
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { modeMismatch, openBlanks, visitorText, SITE_ONLY_STATEMENT } from '../../src/modules/content/blanks.ts';
import { PAGE_DEFINITIONS, PAGE_KEYS, pageTemplate } from '../../src/modules/content/default-pages.ts';
import { LEAD_STATUSES } from '../../src/modules/crm/constants.ts';
import { ADMIN_THEME_KEY } from '../../src/lib/admin-theme.ts';
import { findKarayPublicLegal } from '../../src/modules/karay/legal-public.ts';

const root = new URL('../../', import.meta.url).pathname;
const read = (p) => readFileSync(root + p, 'utf8');
const LEGAL = PAGE_KEYS.filter((k) => PAGE_DEFINITIONS[k].legal);
const DOLU = { sirket: 'Deneme Emlak', unvan: 'Deneme Emlak Ltd.', adres: 'Örnek Sk. 1, Ankara', eposta: 'bilgi@example.test', telefon: '0312 000 00 00', hizmet_bolgesi: 'Ankara' };
const BOS = { sirket: 'Deneme Emlak', unvan: null, adres: '', eposta: null };

describe('YM yasal sayfalar', () => {
  test('YM-07 canlıya çıkış denetimi: onaylı metinde boş yer kaldıysa söyler', () => {
    const betik = read('scripts/prelaunch-check.mjs');
    assert.match(betik, /from\('pages'\)\.select\('key, body, legal_reviewed'\)/);
    assert.match(betik, /p\.legal_reviewed && openBlanks\(p\.body, values\)\.length/);
  });

  test('YM-01 kipin metni', () => {
    assert.deepEqual(LEGAL, ['kvkk', 'privacy', 'cookies', 'terms']);
    for (const k of LEGAL) {
      const t = pageTemplate(k, true);
      assert.notEqual(t, pageTemplate(k, false), k);
      assert.doesNotMatch(t, /\bform|randevu|değerleme|qr-source|Resend|takma adlı|geri döndürülemez özet|sözleşmeye dönüş/iu, k);
      assert.equal(pageTemplate(k, false), PAGE_DEFINITIONS[k].template);
    }
    for (const k of ['kvkk', 'privacy', 'cookies']) assert.ok(pageTemplate(k, true).includes(SITE_ONLY_STATEMENT), k);
    const kvkk = pageTemplate('kvkk', true);
    for (const re of [/IP adresiniz/, /Vercel/, /Supabase/, /Sentry/, /WhatsApp LLC \/ Meta Platforms/, /yalnız çerez bildiriminde onay/i, /KVKK md\.14/, /yurt dışına aktarım/]) assert.match(kvkk, re);
    for (const re of [/formdaki kutu yalnızca bu metni okuduğunuzu belirtir/, /değerleme talebinde/, /Resend/, /\[2 yıl\]/]) assert.match(pageTemplate('kvkk', false), re);
    // Yasal olmayan sayfada kip metni değiştirmez
    assert.equal(pageTemplate('about', true), pageTemplate('about', false));
  });

  test('YM-08 hazır metin imzalanmamış aktarım sözleşmesine dayanmaz', () => {
    for (const k of PAGE_KEYS) for (const siteOnly of [false, true]) assert.doesNotMatch(pageTemplate(k, siteOnly), /standart sözleşme|imza ve bildirim/i, `${k} ${siteOnly}`);
    for (const siteOnly of [false, true]) {
      const kvkk = pageTemplate('kvkk', siteOnly);
      assert.match(kvkk, /Aktarımın dayanağı ve güncel durumu hakkında \{\{eposta\}\} adresinden bilgi alabilirsiniz\./);
      assert.match(kvkk, /barındırma da (?:KVKK bakımından )?yurt dışına aktarımdır/);
    }
    assert.match(pageTemplate('kvkk', false), /kişisel verileriniz yurt dışına aktarılmaktadır/);
  });

  test('YM-09 Google Haritalar bağlantısı', () => {
    assert.match(read('src/modules/properties/location-display.ts'), /https:\/\/www\.google\.com\/maps\//, 'bağlantı kalktıysa cümle de kalkar');
    for (const siteOnly of [false, true]) assert.match(pageTemplate('privacy', siteOnly), /Google Haritalar bağlantıları yalnızca bastığınızda açılır\. Bastığınızda sitemizden ayrılıp Google'a gidersiniz/);
  });

  test('YM-10 metin ile kod', () => {
    const [kvkk, privacy, cookies] = ['kvkk', 'privacy', 'cookies'].map((k) => pageTemplate(k, false));
    // Künyede unvan yok, e-posta var: metin yalnız e-postaya söz verir
    const kunye = findKarayPublicLegal('kunye').sections.map((s) => s.body).join(' ');
    assert.ok(kunye.includes('@'));
    for (const siteOnly of [false, true]) {
      assert.match(pageTemplate('kvkk', siteOnly), /iletişim e-postası KARAYS internet sitesindeki künye sayfasında yer alır/);
      assert.doesNotMatch(pageTemplate('kvkk', siteOnly), /ticaret unvanı/);
    }
    // Talebin "spam" durumu ve süre dolunca silen iş yok
    assert.equal(LEAD_STATUSES.includes('spam'), false);
    assert.doesNotMatch(kvkk, /spam olarak işaretlenen/);
    assert.match(kvkk, /Bu kayıtlar süresi dolunca kendiliğinden silinmez; ofisimiz onları siler/);
    // Formda ve sunumda toplananlar sayılır
    assert.match(read('src/app/actions/public.ts'), /budget_max: d\.budget_max[\s\S]*p_marketing_consent/);
    for (const re of [/bölge, bütçe, büyüklük, oda ve özellik tercihleri/, /yeni ilan ve kampanyalar için iletişim izniniz/, /sunumunu açmanız, baktığınız ilanlar, beğendiğiniz/]) assert.match(kvkk, re);
    for (const re of [/bölge, bütçe ve mülk tercihleri/, /kampanya iletişim izni/, /ilan sunumunu açmanız/]) assert.match(privacy, re);
    // Favori kartları sunucudan numarayla okunur
    assert.match(read('src/app/actions/public.ts'), /export async function getPublicCards\(ids/);
    for (const siteOnly of [false, true]) {
      assert.match(pageTemplate('privacy', siteOnly), /ilan numaraları sunucumuza gönderilir, orada kaydedilmez/);
      const c = pageTemplate('cookies', siteOnly);
      assert.match(c, /ilan numaraları, ilanları gösterebilmek için sunucumuza gönderilir ve orada kaydedilmez/);
      assert.ok(c.includes(`| ${ADMIN_THEME_KEY} |`));
    }
    assert.ok(findKarayPublicLegal('cerez-politikasi').sections.some((s) => s.body.includes(ADMIN_THEME_KEY)));
    for (const t of [kvkk, privacy, cookies]) assert.doesNotMatch(t, /geri döndürülemez/);
  });

  test('YM-11 gizlilik metni video ve sanal turu anlatır', () => {
    const madde = "- Bir ilanda video ya da sanal tur varsa yalnızca siz bastığınızda YouTube, Vimeo ya da Matterport'tan yüklenir. O anda IP adresiniz gibi bağlantı bilgileriniz bu siteye gider ve o sitenin kendi gizlilik kuralları geçerli olur.";
    for (const siteOnly of [false, true]) {
      const liste = pageTemplate('privacy', siteOnly).split('## Üçüncü taraf hizmetler\n')[1].split('\n## ')[0];
      assert.equal(liste.split('\n').filter((s) => s === madde).length, 1, `yalnız site: ${siteOnly}`);
    }
  });

  test('YM-12 KVKK ve çerez metinleri açılan videoyu anlatır', () => {
    const alici = "- Bir ilandaki video ya da sanal turu açarsanız, IP adresiniz gibi bağlantı bilgileriniz YouTube, Vimeo ya da Matterport'a ulaşır.";
    const cerez = 'Bir ilandaki video ya da sanal turu açarsanız o hizmet kendi çerezlerini kullanabilir.';
    const say = (metin, satir) => metin.split('\n').filter((s) => s === satir).length;
    for (const siteOnly of [false, true]) {
      const aktarim = pageTemplate('kvkk', siteOnly).split('## 5. Aktarım\n')[1].split('\n## ')[0];
      assert.equal(say(aktarim, alici), 1, `KVKK, yalnız site: ${siteOnly}`);
      assert.equal(say(pageTemplate('cookies', siteOnly), cerez), 1, `çerez, yalnız site: ${siteOnly}`);
    }
  });

  test('YM-02 boş yerler', () => {
    assert.deepEqual(openBlanks('A {{sirket}} {{ adres }} {{eposta}} {{adres}} [2 yıl] [KVKK](/kvkk) [1] [2 yıl]', BOS), ['Adres (Marka ve Görünüm)', 'E-posta (Marka ve Görünüm)', '[2 yıl]']);
    assert.deepEqual(openBlanks('Tamam {{sirket}} [KVKK](/kvkk)', DOLU), []);
    assert.deepEqual(openBlanks(pageTemplate('kvkk', false), DOLU), ['[2 yıl]', '[10 yıl]', '[90 gün]']);
    assert.deepEqual(openBlanks(pageTemplate('kvkk', true), DOLU), ['[görüşme bilgilerinin saklama süresi]']);
    assert.deepEqual(openBlanks(pageTemplate('terms', true), DOLU), ['[İL]']);
    for (const k of ['privacy', 'cookies']) for (const m of [true, false]) assert.deepEqual(openBlanks(pageTemplate(k, m), DOLU), [], k);
    assert.deepEqual(openBlanks('Eski metin. [HUKUK DANIŞMANI TARAFINDAN DOĞRULANMALIDIR]', DOLU), ['[HUKUK DANIŞMANI TARAFINDAN DOĞRULANMALIDIR]'], 'eski not silinmeden onay yok');
    // Yalnız nokta, çizgi ya da boşluktan oluşan parantez de boş yerdir; sayı dipnotu ve bağlantı değildir
    assert.deepEqual(openBlanks('Süre [...], […], [____], [ - ] ve [1] [..](/kvkk)', DOLU), ['[...]', '[…]', '[____]', '[ - ]']);
  });

  test('YM-03 ziyaretçi parantez görmez', () => {
    for (const k of PAGE_KEYS) for (const m of [true, false]) for (const v of [DOLU, BOS]) {
      const t = visitorText(pageTemplate(k, m), v, PAGE_DEFINITIONS[k].legal);
      assert.doesNotMatch(t.replace(/\[[^\]]+\]\([^)]+\)/g, ''), /[[\]]|\{\{|HUKUK DANIŞMANI/, k);
    }
    assert.equal(visitorText('Süre [2 yıl] olur. [HUKUK DANIŞMANI TARAFINDAN DOĞRULANMALIDIR: tarih]', DOLU, true), 'Süre (henüz belirlenmedi) olur.');
    assert.equal(visitorText('{{adres}} · {{eposta}} · [KVKK](/kvkk)', BOS, true), '(adres henüz eklenmedi) · (e-posta henüz eklenmedi) · [KVKK](/kvkk)');
    assert.equal(visitorText('Süre [...] olur [1].', DOLU, true), 'Süre (henüz belirlenmedi) olur [1].');
    assert.equal(visitorText('Ofisin kendi [notu] kalır', DOLU, false), 'Ofisin kendi [notu] kalır');
    // Hazır metinlerde iç not hiç yok
    assert.doesNotMatch(read('src/modules/content/default-pages.ts'), /HUKUK DANIŞMANI|hukuk danışman/);
  });

  test('YM-04 kaydedilmiş metin ve kip', () => {
    for (const k of LEGAL) {
      assert.equal(modeMismatch(pageTemplate(k, false), true), 'form', k);
      assert.equal(modeMismatch(pageTemplate(k, true), true), null, k);
      assert.equal(modeMismatch(pageTemplate(k, false), false), null, k);
    }
    assert.equal(modeMismatch(pageTemplate('kvkk', true), false), 'no-form');
    // Ofisin kendi yazdığı çekimler de tanınır; benzeyen sözcükler ve "form yoktur" uyarı vermez
    for (const s of ['İletişim formunu doldurduğunuzda', 'formlardaki bilgiler', 'Formlardan gelen', 'iletişim formumuz', 'talep formuna', 'FORMU GÖNDERİNCE', 'form doldurunca', 'randevunuz', 'değerleme talebiniz']) assert.equal(modeMismatch(s, true), 'form', s);
    for (const s of ['Platform bilgisi, bilgi talep etme hakkı', 'bir formülle hesaplanır', 'belge formatı', 'bilgi, performans', 'Bu sitede form yoktur.', 'Sitemizde form bulunmaz.']) assert.equal(modeMismatch(s, true), null, s);
  });

  test('YM-05 onay beyanı', () => {
    const editor = read('src/components/admin/content/page-editor.tsx');
    assert.match(editor, /label="Metni okudum, ofisimin bilgilerine göre düzelttim ve yayımlanmasını onaylıyorum"/);
    assert.match(editor, /disabled=\{blanks\.length > 0 && !reviewed\}\n\s+aria-describedby=\{blanks\.length > 0 \? 'page-blanks' : undefined\}/);
    assert.match(editor, /<div id="page-blanks"/);
    for (const f of globSync('src/**/*.{ts,tsx}', { cwd: root }).filter((x) => /content|icerikler/.test(x))) assert.doesNotMatch(read(f), /hukuk(?:i)? danışman|hukukçu|Hukuken incelendi/i, f);
    const eylem = read('src/app/actions/admin-content.ts');
    const govde = eylem.slice(eylem.indexOf('export async function savePage')).split('\n}\n')[0];
    assert.ok(govde.indexOf('openBlanks(input.body') > 0 && govde.indexOf('openBlanks(input.body') < govde.indexOf('.upsert('), 'yazmadan önce denetlenir');
    assert.match(govde, /legal_reviewed: approved/);
    assert.match(read('src/modules/content/queries.ts'), /!row\?\.legal_reviewed \|\| openBlanks\(source, values\)\.length > 0/);
  });

  test('YM-06 okuma hatasında geniş metin', () => {
    assert.match(read('src/platform/tenant/tenant.ts'), /siteOnlyConfirmed: !siteOnlyRes\.error && siteOnlyRes\.data === true/);
    assert.match(read('src/modules/content/queries.ts'), /pageTemplate\(key, tenant\.siteOnlyConfirmed\)/);
  });
});
