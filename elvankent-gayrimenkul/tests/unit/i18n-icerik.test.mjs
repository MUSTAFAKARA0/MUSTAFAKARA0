/** S5 · Ofisin kendi içeriğinin İngilizcesi: site ayarları, çeviri tablosu okuma katmanı, dizin kararı. Kapalı ofiste ve Türkçede etki yok. */
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { MENU } from '@/i18n/tr/site/menu';
import { postgrestFake, uuid } from '../support/postgrest-fake.mjs';
import { turkceKaynak } from '../support/turkce-kaynak.mjs';

const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), 'utf8');
const ORG = uuid(1);
const t = ceviriciSunucu(MENU, 'en');
// Ortam modül yüklenirken okunur: önce değerler, sonra uygulama modülleri (high-volume testiyle aynı yöntem)
const ortam = { NEXT_PUBLIC_SUPABASE_URL: 'http://sahte.test', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon', SITE_ENV: 'production' };
const eski = Object.fromEntries(Object.keys(ortam).map((k) => [k, process.env[k]]));
Object.assign(process.env, ortam);
const { articleJsonLd, listingJsonLd } = await import('@/modules/seo/jsonld');
const { pageCanonical } = await import('@/modules/seo/og');
const { altBilgiDili, ingilizceAyarlar, ingilizceSite } = await import('@/site-config/ingilizce');
const { parseSiteConfig } = await import('@/site-config/schema');
const ceviri = await import('@/modules/content/ceviri');
const icerik = await import('@/modules/properties/queries');
const asilFetch = globalThis.fetch;
after(() => {
  globalThis.fetch = asilFetch;
  for (const [k, v] of Object.entries(eski)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
});
const sahte = (answer) => { const f = postgrestFake(answer); globalThis.fetch = f.fetch; return f.calls; };
const kiraci = (o = {}) => ({ id: ORG, siteAddress: 'https://ofis.example', settings: {}, site: { status: 'active', published: { header: { languages: o.acik === false ? [] : ['en'] } }, overrides: {} }, ...(o.locale ? { locale: o.locale } : {}), ...(o.onizleme ? { onizleme: true } : {}) });

describe('ICR-1 site ayarındaki metinler', () => {
  const belge = parseSiteConfig({
    header: { languages: ['en'], cta: { label: 'Değerleme isteyin', href: '/degerleme' } },
    navigation: [
      { id: 'a', label: 'Satılık', href: '/satilik' },
      { id: 'b', label: 'Fırsatlar', href: '/ilanlar', en: 'Deals', children: [{ id: 'c', label: 'Bahçeli evler', href: '/satilik-villa' }] },
    ],
    home: { sections: [
      { id: 'hero', type: 'hero', title: 'Yeni eviniz burada', ctaHref: '/ilanlar' },
      { id: 'son', type: 'latest', title: 'Son ilanlar', en: { title: 'Just listed' } },
      { id: 'm1', type: 'text', title: 'Biz kimiz', body: 'Türkçe metin' },
      { id: 'm2', type: 'text', title: 'Neden biz', body: 'Türkçe metin', en: { title: 'Why us', body: 'English text' } },
    ] },
    footer: { about: 'Türkçe tanıtım', copyright: 'Her hakkı saklıdır', columns: [{ id: 'k', title: 'Kurumsal', links: [{ id: 'l', label: 'İletişim', href: '/iletisim' }] }] },
    pages: { blog: { visible: false, title: 'Yazılarımız' } },
  });
  const en = ingilizceSite(belge, t);
  test('menü: ofisin İngilizcesi; değiştirilmemiş varsayılan etiket sitenin İngilizcesi; ötekiler Türkçe işaretli', () => {
    assert.deepEqual(en.navigation.map((i) => [i.label, i.dil]), [['For sale', undefined], ['Deals', undefined]]);
    assert.deepEqual([en.navigation[1].children[0].label, en.navigation[1].children[0].dil], ['Bahçeli evler', 'tr']);
    assert.deepEqual([en.header.cta.label, en.header.cta.dil], ['Değerleme isteyin', 'tr']);
  });
  test('ana sayfa: varsayılanı olan bölümde Türkçe ofis metni düşer, adres kalır; serbest metin Türkçe işaretli kalır', () => {
    const [hero, son, m1, m2] = en.home.sections;
    assert.deepEqual([hero.title, hero.ctaHref], [undefined, '/ilanlar']);
    assert.equal(son.title, 'Just listed');
    assert.deepEqual([m1.title, m1.dil], ['Biz kimiz', 'tr']);
    assert.deepEqual([m2.title, m2.body, m2.dil], ['Why us', 'English text', undefined]);
  });
  test('alt bilgi ve sayfalar', () => {
    assert.deepEqual([en.footer.columns[0].title, en.footer.columns[0].links[0].label, en.footer.copyright], [t('kurumsal'), t('iletisim'), undefined]);
    assert.deepEqual([altBilgiDili(en, 'en'), altBilgiDili(en, 'tr')], ['tr', undefined]);
    assert.deepEqual(en.pages, { blog: { visible: false } });
  });
  test('belge değişmez; `en` alanı olmayan eski belge aynen çözülür', () => {
    assert.equal(belge.navigation[0].label, 'Satılık');
    assert.ok(!('en' in parseSiteConfig({ navigation: [{ id: 'a', label: 'X', href: '/x' }] }).navigation[0]));
    assert.match(read('site-config/load.ts'), /tenant\.locale === 'en' \? ingilizceSite\(/);
  });
  test('hizmet bölgesi serbest metni İngilizcede kullanılmaz: ilçe ve il', () => {
    const s = { service_area: 'Çankaya ve Ankara genelinde', address_district: 'Etimesgut', address_city: 'Ankara', hero_title: 'Başlık', hero_subtitle: 'Alt', display_name: 'Ofis' };
    const e = ingilizceAyarlar(s);
    assert.deepEqual([e.service_area, e.hero_title, e.hero_subtitle, e.display_name], ['Etimesgut, Ankara', null, null, 'Ofis']);
    assert.equal(ingilizceAyarlar({ ...s, address_district: null, address_city: null }).service_area, null);
  });
});

describe('ICR-2 çeviri okuma katmanı', () => {
  const ilan = (n) => ({ id: uuid(n), slug: `i${n}`, title: `Türkçe ${n}`, listing_type: 'sale', category: 'konut', status: 'published', type: null, city: null, district: null, neighborhood: null, cover: [{ id: 'm', alt_text: 'Türkçe fotoğraf', is_cover: true, sort_order: 0 }], images: [], description: 'Türkçe açıklama', seo_title: 'SEO', seo_description: 'SEO açıklama' });
  const cevap = ({ table, params }) => (table === 'content_translations' ? (params.get('select').includes('title') ? [{ id: uuid(2), title: 'English 2' }] : [{ id: uuid(2), fields: { title: 'English 2', description: 'English description text' } }]) : [ilan(1), ilan(2)]);
  test('Türkçede çeviri tablosuna istek gitmez; kartta yeni alan yok', async () => {
    const calls = sahte(cevap);
    const kartlar = await icerik.getPropertiesByIds(ORG, [uuid(1), uuid(2)]);
    assert.deepEqual(kartlar.map((k) => k.title), ['Türkçe 1', 'Türkçe 2']);
    assert.ok(kartlar.every((k) => !('ceviri' in k)));
    assert.ok(calls.every((c) => c.table !== 'content_translations'));
  });
  test('İngilizcede yalnız çevrilen kart değişir; istek ofisle, dille ve kimlikle sınırlı', async () => {
    const calls = sahte(cevap);
    const [a, b] = await icerik.getPropertiesByIds(ORG, [uuid(1), uuid(2)], 'en');
    assert.deepEqual([a.title, a.ceviri, a.cover.alt_text], ['Türkçe 1', undefined, 'Türkçe fotoğraf']);
    assert.deepEqual([b.title, b.ceviri, b.cover.alt_text], ['English 2', 'en', null]);
    const c = calls.find((x) => x.table === 'content_translations');
    assert.deepEqual([c.params.get('organization_id'), c.params.get('locale'), c.params.get('property_id')], [`eq.${ORG}`, 'eq.en', `in.(${uuid(1)},${uuid(2)})`]);
    assert.ok(!/fields(,|$)/.test(c.params.get('select')), 'listede uzun metin taşınmaz');
  });
  test('detay: Türkçe arama motoru metni İngilizcede kullanılmaz', async () => {
    sahte(cevap);
    const [, b] = await icerik.getPropertyDetailsByIds(ORG, [uuid(1), uuid(2)], 'en');
    assert.deepEqual([b.title, b.description, b.seoTitle, b.seoDescription, b.ceviri], ['English 2', 'English description text', null, null, 'en']);
  });
  test('kayıttaki bilinmeyen alan ve yanlış tip atılır; İngilizcesi yazılmamış soru görünmez', () => {
    assert.deepEqual(ceviri.ceviriAlanlari({ title: 5, body: 'Metin', html: '<b>', faqs: [{ q: '', a: '' }, { q: 'Q?', a: 'A.', x: 1 }, null] }), { title: undefined, description: undefined, excerpt: undefined, intro: undefined, body: 'Metin', faqs: [{ q: 'Q?', a: 'A.' }] });
    assert.deepEqual(Object.values(ceviri.ceviriAlanlari(null)).filter(Boolean), []);
  });
  test('İngilizcesi yayında olmayan ofiste çeviri kimlikleri hiç sorulmaz', async () => {
    const calls = sahte(cevap);
    assert.equal((await ceviri.cevrilmisKimlikler(kiraci({ acik: false }), 'ilan')).size, 0);
    assert.equal(calls.length, 0);
    assert.deepEqual([...(await ceviri.cevrilmisKimlikler(kiraci(), 'ilan'))], [uuid(2)]);
  });
  test('tablo yokken (bekleyen geçiş uygulanmamış) Türkçe metin görünür, hata olmaz ve tablo her istekte yeniden sorulmaz', async () => {
    const calls = sahte(({ table }) => (table === 'content_translations' ? { status: 404, body: { code: 'PGRST205', message: 'yok' } } : [ilan(1)]));
    for (let i = 0; i < 3; i++) assert.equal((await icerik.getPropertiesByIds(ORG, [uuid(1)], 'en'))[0].title, 'Türkçe 1');
    assert.equal(calls.filter((c) => c.table === 'content_translations').length, 1);
  });
});

describe('ICR-3 dizin kararı ve yapılandırılmış veri', () => {
  test('çeviri varsa iki dilde karşılıklı hreflang, İngilizcede noindex yok; yoksa noindex, follow', () => {
    const languages = { tr: '/ilan/x', en: '/en/ilan/x', 'x-default': '/ilan/x' };
    assert.deepEqual(pageCanonical(kiraci(), '/ilan/x', { ceviriVar: true }), { alternates: { canonical: '/ilan/x', languages } });
    assert.deepEqual(pageCanonical(kiraci({ locale: 'en' }), '/ilan/x', { ceviriVar: true }), { alternates: { canonical: '/en/ilan/x', languages } });
    assert.deepEqual(pageCanonical(kiraci({ locale: 'en' }), '/ilan/x').robots, { index: false, follow: true });
    assert.deepEqual(pageCanonical(kiraci({ acik: false }), '/ilan/x', { ceviriVar: true }), { alternates: { canonical: '/ilan/x' } });
  });
  test('taslak önizlemesinde robots ve hreflang yazılmaz: düzenin noindex, nofollow kararı kalır', () => {
    for (const p of ['/ilan/x', '/blog/x', '/']) assert.deepEqual(Object.keys(pageCanonical(kiraci({ locale: 'en', onizleme: true }), p, { ceviriVar: true })), ['alternates']);
    assert.equal(pageCanonical(kiraci({ locale: 'en', onizleme: true }), '/ilan/x').robots, undefined);
  });
  test('inLanguage içeriğin gerçek dilidir', () => {
    const p = { slug: 'x', title: 'X', images: [], category: 'konut', listingType: 'sale', typeSlug: 'daire' };
    const k = { ...kiraci({ locale: 'en' }), settings: { display_name: 'Ofis' }, baseUrl: 'https://ofis.example' };
    assert.deepEqual([listingJsonLd(k, p).inLanguage, listingJsonLd(k, { ...p, ceviri: 'en' }).inLanguage], ['tr-TR', 'en-GB']);
    const y = { slug: 'x', title: 'X', excerpt: null, publishedAt: '2026-01-01', updatedAt: '2026-01-01', imageUrl: null };
    assert.deepEqual([articleJsonLd(k, y).inLanguage, articleJsonLd(k, { ...y, ceviri: 'en' }).inLanguage], ['tr-TR', 'en-GB']);
    assert.ok(!('inLanguage' in listingJsonLd({ ...k, locale: undefined }, p)));
  });
  test('üç yer birlikte: sayfa üst verisi, site haritası ve JSON-LD aynı işareti kullanır', () => {
    for (const f of ['app/t/[tenant]/ilan/[slug]/page.tsx', 'app/t/[tenant]/blog/[slug]/page.tsx', 'app/t/[tenant]/bolgeler/[slug]/page.tsx']) assert.match(read(f), /pageCanonical\([^)]*\{ ceviriVar/, f);
    assert.match(read('app/t/[tenant]/site-haritasi-xml/route.ts'), /hreflangYollari\(e\.path, e\.ceviriVar\)/);
  });
});

describe('ICR-4 markdown bağlantıları', () => {
  test('İngilizce sayfada site içi bağlantı /en öneki alır (dilliYol); her satır içi parça sayfanın dilini taşır', () => {
    const src = read('modules/content/markdown.tsx');
    assert.match(src, /href=\{dilliYol\(dil, href\)\}/);
    assert.equal((src.match(/renderInline\(/g) ?? []).length, (src.match(/renderInline\([^\n]*(?:, dil\)|useLocale\(\)\)|dil: Locale\))/g) ?? []).length);
  });
});

describe('ICR-5 panel', () => {
  test('anahtar taslak akışındadır, varsayılan kapalı; İngilizce alanlar yalnız açıkken görünür', async () => {
    const f = await turkceKaynak('src/components/site-editor/structure-forms.tsx');
    assert.match(f, /label="İngilizce siteyi aç"/);
    assert.match(f, /set\("languages", v \? \["en"\] : \[\]\)/);
    assert.deepEqual(parseSiteConfig({}).header.languages, []);
    for (const p of ['admin/(panel)/site', 'platform/(konsol)/siteler/[id]']) for (const s of ['menu', 'ana-sayfa', 'footer']) assert.match(read(`app/${p}/${s}/page.tsx`), /english=\{site\.draft\.header\.languages\.includes\('en'\)\}/, `${p}/${s}`);
  });
  test('kaydetme içeriğin kendi yetkisini ister; yasal sayfada alan çizilmez', () => {
    assert.match(read('app/actions/admin-ceviri.ts'), /requirePermission\(tur === 'ilan' \? 'properties\.update' : 'content\.manage'\)/);
    assert.match(read('app/admin/(panel)/icerikler/sayfa/[key]/page.tsx'), /page\.id && !def\.legal && <IngilizceMetin/);
  });
});
