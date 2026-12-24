/**
 * Dil paketi S4: SEO ve görseller. İngilizcesi kapalı ofiste hiçbir çıktı değişmez; açıkken Türkçe sayfaya yalnız hreflang eklenir.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { SEO } from '@/i18n/tr/site/seo';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import { breadcrumbJsonLd, listingJsonLd, organizationJsonLd, websiteJsonLd } from '@/modules/seo/jsonld';
import { baseOpenGraph, listingOgImage, pageCanonical, pageShare, shareUrl, siteOgImage } from '@/modules/seo/og';
import { hreflangYollari, ingilizceYayinda } from '@/modules/seo/diller';
import { buildSiteMetadata, pageRobots } from '@/modules/seo/site-metadata';

const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), 'utf8');
const settings = { display_name: 'Ofis', description: 'Türkçe tanıtım', tagline: null, service_area: 'Etimesgut', og_image_url: null, updated_at: '2026-01-01T00:00:00Z', opening_hours: null };
const kiraci = ({ acik = true, locale, robots, status = 'active', adres = 'https://ofis.example' } = {}) => ({
  settings, locale, baseUrl: 'https://ofis.example', siteAddress: adres,
  site: { status, published: { header: { languages: acik ? ['en'] : [] }, ...(robots ? { seo: { robots } } : {}) }, overrides: {} },
});
const PATHS = ['/', '/ilanlar', '/satilik?sayfa=2', '/iletisim', '/degerleme', '/ilan/x', '/blog', '/blog/x', '/bolgeler', '/bolgeler/x', '/hakkimizda', '/hizmetlerimiz', '/kvkk', '/favoriler', '/karsilastir'];

let onceki;
before(() => { onceki = process.env.SITE_ENV; process.env.SITE_ENV = 'production'; });
after(() => { if (onceki === undefined) delete process.env.SITE_ENV; else process.env.SITE_ENV = onceki; });

describe('I18N-SEO kapalı ofis', () => {
  test('üst veri yalnız öneksiz canonical: hreflang ve robots anahtarı hiç yazılmaz', () => {
    assert.equal(ingilizceYayinda(kiraci({ acik: false })), false);
    for (const p of PATHS) assert.deepEqual(pageCanonical(kiraci({ acik: false }), p), { alternates: { canonical: p } }, p);
  });
  test('robots.txt ve site haritası eklerini yalnız İngilizcesi yayında olan ofiste yazar', () => {
    assert.match(read('app/t/[tenant]/robots.txt/route.ts'), /\.\.\.\(ingilizceYayinda\(tenant\) \? \['Disallow: \/en\/koleksiyon\/'/);
    const sm = read('app/t/[tenant]/site-haritasi-xml/route.ts');
    assert.match(sm, /const cokDilli = listed && ingilizceYayinda\(tenant\);\n/);
    // Çeviri sorguları ve İngilizce satırlar yalnız bu koşulun altında
    assert.match(sm, /= cokDilli \? await Promise\.all\(\[cevrilmisKimlikler/);
    assert.equal((sm.match(/cokDilli && \(/g) ?? []).length, 2);
    assert.match(sm, /\n {2}if \(cokDilli\) \{\n {4}for \(const e of \[\.\.\.entries\]\)/);
    assert.match(sm, /\$\{cokDilli \? ' xmlns:xhtml=/);
  });
});

describe('I18N-SEO canonical ve hreflang', () => {
  test('iki dilde dizine açık sayfa: kendi canonical adresi, iki dilde aynı hreflang kümesi (tr, en, x-default)', () => {
    for (const [p, en] of [['/', '/en'], ['/ilanlar', '/en/ilanlar'], ['/satilik?sayfa=2', '/en/satilik?sayfa=2'], ['/iletisim', '/en/iletisim'], ['/degerleme', '/en/degerleme']]) {
      const languages = { tr: p, en, 'x-default': p };
      assert.deepEqual(pageCanonical(kiraci(), p), { alternates: { canonical: p, languages } }, p);
      assert.deepEqual(pageCanonical(kiraci({ locale: 'en' }), p), { alternates: { canonical: en, languages } }, en);
    }
  });
  test('çevirisi olmayan içerik: Türkçe sayfa değişmez; İngilizce sayfa noindex, follow ve kendi canonical adresi (Türkçeye canonical YOK)', () => {
    for (const p of ['/ilan/x', '/blog', '/blog/x', '/bolgeler', '/bolgeler/x', '/hakkimizda', '/hizmetlerimiz', '/kvkk', '/gizlilik-politikasi']) {
      assert.deepEqual(pageCanonical(kiraci(), p), { alternates: { canonical: p } }, p);
      assert.deepEqual(pageCanonical(kiraci({ locale: 'en' }), p), { alternates: { canonical: `/en${p}` }, robots: { index: false, follow: true } }, p);
      assert.equal(hreflangYollari(p), null);
    }
    assert.deepEqual(pageCanonical(kiraci({ locale: 'en' }), '/ilan/x', { ceviriVar: true }), { alternates: { canonical: '/en/ilan/x', languages: { tr: '/ilan/x', en: '/en/ilan/x', 'x-default': '/ilan/x' } } });
  });
  test('süzgeçli liste ve kişisel sayfalar hreflang almaz; ilan listesi /ilan sanılmaz', () => {
    assert.deepEqual(pageCanonical(kiraci(), '/satilik', { dizinDisi: true }), { alternates: { canonical: '/satilik' } });
    for (const p of ['/favoriler', '/karsilastir']) assert.deepEqual(pageCanonical(kiraci({ locale: 'en' }), p), { alternates: { canonical: `/en${p}` } });
    assert.ok(hreflangYollari('/satilik') && hreflangYollari('/ilanlar'));
  });
  test('dizine kapalı site: hreflang yok, robots yazılmaz (düzenin noindex, nofollow kararı kalır)', () => {
    for (const k of [{ robots: 'noindex' }, { status: 'maintenance' }])
      for (const p of ['/', '/ilan/x']) assert.deepEqual(pageCanonical(kiraci({ ...k, locale: 'en' }), p), { alternates: { canonical: p === '/' ? '/en' : '/en/ilan/x' } });
    assert.deepEqual(pageCanonical(kiraci({ adres: null }), '/'), {});
    process.env.SITE_ENV = 'demo';
    assert.deepEqual(pageCanonical(kiraci(), '/'), { alternates: { canonical: '/' } });
    process.env.SITE_ENV = 'production';
    assert.deepEqual({ ...pageCanonical(kiraci({ locale: 'en' }), '/ilan/x'), ...pageRobots(true, null) }.robots, { index: false, follow: false });
  });
  test('ilan sayfası robots kararını pageCanonical kararından SONRA birleştirir', () => {
    const s = read('app/t/[tenant]/ilan/[slug]/page.tsx');
    assert.ok(s.indexOf('...pageCanonical(') > 0 && s.indexOf('...pageCanonical(') < s.indexOf("...pageRobots(await siteIsNoindex(tenant), p.isDemo"));
  });
});

describe('I18N-SEO paylaşım ve başlık', () => {
  test('og:url, og:image ve og:locale sayfa dilinde; Türkçede bugünkü değerler', () => {
    assert.deepEqual(baseOpenGraph({ settings }), { locale: 'tr_TR', siteName: 'Ofis' });
    assert.deepEqual(baseOpenGraph({ settings, locale: 'en' }), { locale: 'en_GB', alternateLocale: 'tr_TR', siteName: 'Ofis' });
    assert.equal(shareUrl(kiraci({ locale: 'en' }), '/iletisim'), '/en/iletisim');
    assert.match(siteOgImage({ settings }).url, /^\/og\?v=/);
    assert.match(pageShare(kiraci({ locale: 'en' }), { title: 'x', path: '/' }).openGraph.images[0].url, /^\/en\/og\?v=/);
    const p = { slug: 'x', title: 'X', updatedAt: '2026-01-01T00:00:00Z' };
    assert.match(listingOgImage(p).url, /^\/ilan\/x\/og\?v=/);
    assert.match(listingOgImage(p, 'en').url, /^\/en\/ilan\/x\/og\?v=/);
  });
  test('site başlığı ve açıklaması: Türkçede ofisin metni, İngilizcede hazır İngilizce metin', () => {
    const i = { settings, seo: { title: 'Özel başlık', description: null, robots: 'index' }, baseUrl: 'https://ofis.example', indexable: true, active: true, preview: false };
    const [tr, en] = [buildSiteMetadata(i), buildSiteMetadata({ ...i, t: ceviriciSunucu(SEO, 'en') })];
    assert.deepEqual([tr.title.default, tr.description, tr.openGraph.locale], ['Özel başlık', 'Türkçe tanıtım', 'tr_TR']);
    assert.deepEqual([en.title.default, en.openGraph.locale], ['Ofis | Properties for sale and for rent', 'en_GB']);
    assert.equal(en.description, 'Ofis: apartments, villas, commercial properties and land for sale and for rent in Etimesgut.');
    assert.equal(en.manifest, tr.manifest);
    const bos = buildSiteMetadata({ ...i, settings: { ...settings, description: null }, seo: { ...i.seo, title: null } });
    assert.equal(bos.title.default, 'Ofis | Satılık ve kiralık gayrimenkuller');
    assert.equal(bos.description, 'Ofis: Etimesgut satılık ve kiralık daire, villa, ticari gayrimenkul ve arsa ilanları.');
  });
});

describe('I18N-SEO yapılandırılmış veri', () => {
  const [tr, en] = [kiraci(), kiraci({ locale: 'en' })];
  test('kuruluş kimliği iki dilde aynı; site adresi ve inLanguage sayfa dilinde', () => {
    assert.equal(organizationJsonLd(en)['@id'], organizationJsonLd(tr)['@id']);
    assert.equal(organizationJsonLd(tr).description, 'Türkçe tanıtım');
    assert.equal('description' in organizationJsonLd(en), false);
    assert.deepEqual([websiteJsonLd(tr)['@id'], websiteJsonLd(tr).url, websiteJsonLd(tr).inLanguage], ['https://ofis.example/#website', 'https://ofis.example/', 'tr-TR']);
    assert.deepEqual([websiteJsonLd(en)['@id'], websiteJsonLd(en).url, websiteJsonLd(en).inLanguage], ['https://ofis.example/en#website', 'https://ofis.example/en', 'en-GB']);
  });
  test('sayfa konumu ve ilan adresi /en altında; metni Türkçe kalan ilanda inLanguage tr-TR, Türkçe çıktıda yeni anahtar yok', () => {
    assert.equal(breadcrumbJsonLd(en, [{ name: 'Home', path: '/' }]).itemListElement[0].item, 'https://ofis.example/en');
    assert.equal(breadcrumbJsonLd(tr, [{ name: 'x', path: '/ilanlar' }]).itemListElement[0].item, 'https://ofis.example/ilanlar');
    const p = { slug: 'x', title: 'X', images: [], category: 'konut', typeSlug: 'daire', listingType: 'sale', cityName: 'Ankara', roomCount: null };
    const [a, b] = [listingJsonLd(tr, p), listingJsonLd(en, p, ceviriciSunucu(ILAN, 'en'))];
    assert.deepEqual([a.url, a.category, 'inLanguage' in a], ['https://ofis.example/ilan/x', 'Satılık Konut', false]);
    assert.deepEqual([b.url, b['@id'], b.category, b.inLanguage], ['https://ofis.example/en/ilan/x', 'https://ofis.example/en/ilan/x', 'For sale Residential', 'tr-TR']);
  });
});

describe('I18N-SEO küçük uçlar', () => {
  test('boş liste önerileri sayfa dilinde; karşılaştırma çubuğu /en/karsilastir sayfasında da gizli', () => {
    assert.match(read('components/site/site-listing.tsx'), /emptySuggestions\(.*getT\(BOS_DURUM\)\)/);
    assert.match(read('components/layout/site-extras.tsx'), /stripTenantPrefix\(pathname\)\.startsWith\('\/karsilastir'\)/);
  });
  test('sayı girişi dilin binlik ayracını kullanır; dışarı verilen değer yalnız rakamdır', () => {
    const s = read('components/ui/number-input.tsx');
    assert.match(s, /BICIMLEYICI\[useLocale\(\)\]/);
    assert.match(s, /replace\(\/\\D\/g, ''\)/);
    assert.deepEqual(['tr-TR', 'en-GB'].map((l) => new Intl.NumberFormat(l).format(4250000)), ['4.250.000', '4,250,000']);
  });
});
