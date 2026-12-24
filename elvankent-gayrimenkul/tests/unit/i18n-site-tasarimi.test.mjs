/**
 * Dil paketi B1: site yönetimi, tasarım, Marka ve Görünüm. Taslağa yazılan SİTE İÇERİĞİ panel dilinden etkilenmez.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { MARKA_FORMU } from '@/i18n/tr/panel/marka-formu';
import { SITE_ISLEM } from '@/i18n/tr/panel/site-islem';
import { SITE_TASARIMI } from '@/i18n/tr/panel/site-tasarimi';
import { TASARIM_AYRINTI } from '@/i18n/tr/taksonomi/tasarim-ayrinti';
import { svgLogoProblem } from '@/lib/svg-logo';
import { BrandingError, processBranding } from '@/modules/media/branding';
import { companySchema, licenseSchema, sirketSemasi, belgeSemasi } from '@/modules/content/settings-schema';
import { buildContrastReport, formatRatio } from '@/platform/branding/contrast-report';
import { brandInputError, brandSchema, firstIssue } from '@/site-editor/brand-input';
import { headerSchema } from '@/site-config/schema';
import { FAMILY_META } from '@/site-factory/catalog-meta';
import { DENSITY_LABELS } from '@/site-factory/catalog-segments';
import { DESIGN_FAMILIES, familyParts, PART_LABELS } from '@/site-factory/families';
import { resolveStyle, THEMES } from '@/theme-engine/themes';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const en = (m) => ceviriciSunucu(m, 'en');
const TURKCE = /[çğıöşüÇĞİÖŞÜ]/;

describe('I18N-B1 karşılık sözlükleri', () => {
  test('tasarım ayrıntılarının Türkçesi kaynağıyla aynı ve eksiksiz', () => {
    const o = { bolumSayisi: { other: '{n} bölüm' } };
    for (const t of Object.values(THEMES)) Object.assign(o, { [`tema.${t.id}.aciklama`]: t.description, [`tema.${t.id}.kime`]: t.audience });
    for (const [f, m] of Object.entries(FAMILY_META)) {
      m.tags.forEach((x, i) => (o[`etiket.${f}.${i}`] = x));
      m.bestFor.forEach((x, i) => (o[`uygun.${f}.${i}`] = x));
      if (m.notFor) o[`uygunDegil.${f}`] = m.notFor;
      m.mood.forEach((x, i) => (o[`ton.${f}.${i}`] = x));
    }
    for (const [g, m] of Object.entries(PART_LABELS)) for (const [k, v] of Object.entries(m)) o[`parca.${g}.${k}`] = v;
    assert.deepEqual({ ...TASARIM_AYRINTI.tr }, o);
    for (const [k, v] of Object.entries(DENSITY_LABELS)) assert.equal(SITE_TASARIMI.tr[`yogunluk.${k}`], v);
  });
  test('şemalarda dile bağlı olmadan yazılan iletiler sözlükle aynı', () => {
    assert.ok(read('src/theme-engine/settings.ts').includes(`'${SITE_ISLEM.tr['sema.renk']}'`));
    for (const k of ['sema.baglanti', 'sema.deger']) assert.ok(read('src/site-config/schema.ts').includes(`'${SITE_ISLEM.tr[k]}'`), k);
  });
  test('aile parçaları Türkçede bugünkü adlardır', () => {
    const f = DESIGN_FAMILIES.find((x) => x.id === 'klasik-guven');
    const parca = familyParts(f, resolveStyle({ theme: f.theme, style: f.style }));
    assert.ok(parca.includes('Fotoğraf üstü hero'));
    assert.equal(parca.at(-1), `${f.home.length} bölüm`);
  });
});

describe('I18N-B1 iletiler iki dilde', () => {
  const kotu = { display_name: 'x', primary_color: 'z', accent_color: '#123456', email: 'x', instagram_url: 'abc', legal_name: 'a'.repeat(200) };
  const marka = brandSchema.safeParse({ ...Object.fromEntries(Object.keys(brandSchema.shape).map((k) => [k, ''])), ...kotu }).error;
  test('marka formu: aynı alanlar, çevrilmiş ileti', () => {
    const [tr, ing] = [brandInputError(marka), brandInputError(marka, en)];
    assert.equal(tr.message, 'Firma adı en az 2 karakter olmalıdır.');
    assert.equal(ing.message, 'Company name must be at least 2 characters long.');
    assert.deepEqual(Object.keys(ing.fieldErrors), Object.keys(tr.fieldErrors));
    for (const m of Object.values(ing.fieldErrors).flat()) assert.doesNotMatch(m, TURKCE);
    assert.equal(tr.fieldErrors.instagram_url[0], 'Bağlantı https:// ile başlamalıdır.');
  });
  test('bölüm kaydı: şema iletisi ve yolu', () => {
    const e = headerSchema.safeParse({ cta: { label: 'Yaz', href: 'javascript:1' } }).error;
    assert.match(firstIssue(e), /^Bağlantı "\/" ile başlayan site içi bir adres veya .* \(cta › href\)$/);
    assert.match(firstIssue(e, en), /^The link must be an address on your site .* \(cta › href\)$/);
  });
  test('şirket ayarları ve yetki belgesi: aynı kural, iki dilde ileti', () => {
    const v = { display_name: 'x', primary_color: 'z', accent_color: 'z', phone: '1', whatsapp: null, email: 'x', postal_code: '1', office_latitude: 999, office_longitude: null, opening_hours: [{ days: [], opens: '9', closes: '8' }], instagram_url: 'abc', tagline: 'a\u202Eb', legal_name: 'a'.repeat(200) };
    const [a, b] = [companySchema.safeParse(v).error.issues, sirketSemasi(en).safeParse(v).error.issues];
    assert.ok(a.length >= 11, String(a.length));
    assert.deepEqual(b.map((i) => i.path), a.map((i) => i.path));
    for (const i of b) assert.doesNotMatch(i.message, TURKCE);
    const [x, y] = [licenseSchema.safeParse({ license_no: '??' }).error.issues[0].message, belgeSemasi(en).safeParse({ license_no: '??' }).error.issues[0].message];
    assert.equal(x, 'Yetki belgesi numarası yalnız rakam, harf ve tire içerebilir (3–20 karakter).');
    assert.doesNotMatch(y, TURKCE);
  });
  test('görsel ve önizleme iletileri', async () => {
    const e = await processBranding('hero', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')).catch((x) => x);
    assert.ok(e instanceof BrandingError);
    assert.equal(e.message, 'SVG yalnızca logo ve site simgesi için kabul edilir. Bu alan için JPG, PNG veya WEBP yükleyin.');
    assert.doesNotMatch(e.ileti(en), TURKCE);
    assert.match(svgLogoProblem('<script', 1), /güvenlik nedeniyle/);
    assert.match(read('src/site-editor/preview-link.ts'), /NO_SITE_ADDRESS: Ileti = \(_, cevir\) => cevir\(SITE_ISLEM\)\('adresYok'\)/);
  });
  test('renk okunabilirliği: ölçüler dilden bağımsız', () => {
    const [tr, ing] = [buildContrastReport('#0e4d45', '#b5813a'), buildContrastReport('#0e4d45', '#b5813a', en(MARKA_FORMU))];
    const olcu = (r) => r.map((x) => ({ ...x, label: '' }));
    assert.deepEqual(olcu(ing), olcu(tr));
    for (const r of ing) assert.doesNotMatch(r.label, TURKCE);
    assert.deepEqual([formatRatio(4.86), formatRatio(4.86, 'en')], ['4,8:1', '4.8:1']);
  });
});

describe('I18N-B1 sınırlar', () => {
  test('menüye eklenen bağlantının adı site içeriğidir: her panel dilinde Türkçe', () => {
    const s = read('src/components/site-editor/structure-forms.tsx');
    assert.match(s, /const SAYFA_ADLARI = INTERNAL_PAGES\(trCevirici\(SITE_FORMLARI\)\);/);
    assert.match(s, /\(SAYFA_ADLARI\.find\(\(p\) => p\.href === e\.target\.value\)/);
  });
  test('izinsiz ailelerin adı tarayıcıya gitmez: katalog sözlükleri site-editor istemci bileşenlerinde içe aktarılmaz', () => {
    for (const f of ['appearance-forms', 'design-family-picker', 'family-card', 'family-catalog', 'family-preview-dialog', 'structure-forms']) assert.doesNotMatch(read(`src/components/site-editor/${f}.tsx`), /from ['"][^'"]*(?:taksonomi\/tasarim|tasarim-dili|tasarim-metni)/, f);
    assert.match(read('src/site-editor/tasarim-metni.ts'), /^import 'server-only';/);
  });
  test('önizleme çerçevesi: yalnız kendi şeridi ?dil= ile çevrilir, site Türkçe çizilir', () => {
    const s = read('src/app/site-onizleme/ofis/page.tsx');
    assert.match(s, /const dil = sp\.dil === 'en' \? 'en' : 'tr';/);
    assert.doesNotMatch(s, /setLocale|panelDili/);
  });
  test('tema galerisi metinleri Türkçede sayfaya eklenmez', () => {
    assert.match(read('src/site-editor/tasarim-metni.ts'), /if \(getT\(TASARIM_AYRINTI\)\.locale === 'tr'\) return undefined;/);
  });
});
