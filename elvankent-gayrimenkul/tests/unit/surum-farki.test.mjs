/**
 * Site sürümleri arasındaki fark (site-editor/revision-diff.ts, compare.ts).
 *
 *  SF-01  Hangi sayfa, hangi bölüm, ne değişti: eklendi / silindi / taşındı / değişti; metinde eski ve yeni
 *  SF-02  Sıra değişince yalnız yeri değişen öğe "taşındı"; silinen öğe ötekileri taşınmış göstermez
 *  SF-03  Kaydedilmemiş menü, ana sayfa ve alt bölüm varsayılan içerikle karşılaştırılır; yalnız biçim farkı fark sayılmaz
 *  SF-04  Marka: taslaktaki bekleyen değişiklik; eski sürümde olmayan alan ve marka
 *  SF-05  Tanınmayan alan / değer: genel ifade; ekranda teknik anahtar, JSON ya da dosya yolu yok
 *  SF-06  Şemanın izin verdiği en büyük belge hızlı; uzun metinde değişen her yer, değişmeyen kısım kısaltılmış
 *  SF-07  Okuma: yalnız istenen ofis ve sürümler okunur, hiçbir şey yazılmaz; geçersiz adres değeri
 *  SF-08  Adlar site düzenleyici formlarındakiyle aynı; çıktı HTML olarak basılmaz
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { diffSiteVersions, revisionSnapshot, currentSnapshot } = await import('@/site-editor/revision-diff');
const { compareSiteVersions, parseVersionRef } = await import('@/site-editor/compare');
const { BRAND_FIELDS, DEFAULT_HOME_SECTIONS } = await import('@/site-config/schema');
const { defaultNavigation } = await import('@/site-config/defaults');
const { HOME_SECTION_NAMES } = await import('@/site-editor/revision-diff-labels');

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const SETTINGS = { ...Object.fromEntries(BRAND_FIELDS.map((k) => [k, null])), organization_id: 'x', display_name: 'Ofis', primary_color: '#112233', accent_color: '#445566', phone: '0312 000 00 00', updated_at: '2026-01-01' };
const BRAND = Object.fromEntries(BRAND_FIELDS.map((k) => [k, SETTINGS[k]]));
const diff = (a, b) => diffSiteVersions(revisionSnapshot({ brand: BRAND, ...a }), revisionSnapshot({ brand: BRAND, ...b }));
/** "sayfa › bölüm › ne" → satır */
const rows = (d) => d.pages.flatMap((p) => p.sections.flatMap((s) => s.changes.map((c) => ({ at: `${p.name} › ${s.name}`, ...c }))));
const only = (a, b) => {
  const list = rows(diff(a, b));
  assert.equal(list.length, 1, JSON.stringify(list));
  return list[0];
};
const nav = (...labels) => labels.map((l) => ({ id: l.toLowerCase(), label: l, href: `/${l.toLowerCase()}`, visible: true, children: [] }));
const home = (...sections) => ({ sections });
const sec = (id, type, extra = {}) => ({ id, type, enabled: true, ...extra });

describe('SF-01: ne değişti', () => {
  test('metin: eski ve yeni değer; boştan doluya eklendi, doludan boşa silindi', () => {
    const at = 'Ana sayfa › Karşılama alanı (arama)';
    const h = (title) => ({ home: home(sec('hero', 'hero', title ? { title } : {})) });
    assert.deepEqual(only(h('Eski başlık'), h('Yeni başlık')), { at, kind: 'changed', what: 'Başlık', before: 'Eski başlık', after: 'Yeni başlık' });
    assert.deepEqual(only(h(), h('Yeni')), { at, kind: 'added', what: 'Başlık', after: 'Yeni' });
    assert.deepEqual(only(h('Eski'), h()), { at, kind: 'removed', what: 'Başlık', before: 'Eski' });
    assert.equal(only({ home: home(sec('m', 'text', { body: 'a b' })) }, { home: home(sec('m', 'text', { body: 'a\n\nb' })) }).note, 'Yalnız boşluk ya da satır düzeni değişti.');
  });

  test('ana sayfa bölümü eklenir, silinir, gizlenir', () => {
    const base = [sec('hero', 'hero'), sec('blog', 'blog')];
    const added = only({ home: home(...base) }, { home: home(...base, sec('t1', 'text', { title: 'Biz', body: 'Merhaba' })) });
    assert.deepEqual(added, { at: 'Ana sayfa › Metin bölümü: Biz', kind: 'added', what: 'Bölüm', after: 'Biz\nMerhaba' });
    assert.equal(only({ home: home(...base) }, { home: home(base[0]) }).kind, 'removed');
    const hidden = only({ home: home(...base) }, { home: home(base[0], { ...base[1], enabled: false }) });
    assert.deepEqual([hidden.what, hidden.before, hidden.after], ['Görünürlük', 'Görünüyor', 'Gizli']);
  });

  test('ana sayfa bölümleri yeni sürümdeki sırayla, silinenler sonda', () => {
    const d = diff({ home: home(sec('blog', 'blog'), sec('hero', 'hero')) }, { home: home(sec('hero', 'hero', { title: 'Merhaba' }), sec('t', 'text', { title: 'Biz' })) });
    assert.deepEqual(d.pages[0].sections.map((x) => x.name), ['Karşılama alanı (arama)', 'Metin bölümü: Biz', 'Blog / Rehber']);
  });

  test('aynı adlı ve başlıksız metin bölümleri ayırt edilir', () => {
    const at = (a, b) => rows(diff({ home: home(...a) }, { home: home(...b) })).map((c) => `${c.at} › ${c.what}`);
    const biz = (id, body) => sec(id, 'text', { title: 'Biz', body });
    assert.deepEqual(at([sec('hero', 'hero'), biz('t1', 'a'), biz('t2', 'b')], [sec('hero', 'hero'), biz('t1', 'a1'), biz('t2', 'b1')]), [
      'Ana sayfa › Metin bölümü: Biz (2. sırada) › Metin',
      'Ana sayfa › Metin bölümü: Biz (3. sırada) › Metin',
    ]);
    // Silinen ile aynı adlı eklenen bölüm de karışmaz
    assert.deepEqual(at([biz('t1', 'a')], [biz('t2', 'b')]), ['Ana sayfa › Metin bölümü: Biz (1. sırada) › Bölüm', 'Ana sayfa › Metin bölümü: Biz (eski sürümde 1. sırada) › Bölüm']);
    // Başlıksız bölüm metninin ilk sözcükleriyle anılır; metni de yoksa sırasıyla
    const [x, y] = [sec('x', 'text', { body: 'Hafta sonu\nda açığız, bekleriz efendim, buyurun' }), sec('y', 'text', { description: 'Kısa' })];
    assert.deepEqual(at([x, y], [y, x]), ['Ana sayfa › Metin bölümü: “Hafta sonu da açığız, bekleriz…” › Bölüm']);
    assert.deepEqual(at([sec('x', 'text'), sec('y', 'text')], [sec('x', 'text'), sec('y', 'text', { enabled: false })]), ['Ana sayfa › Metin bölümü (2. sırada) › Görünürlük']);
  });

  test('sayfa ayarı kendi sayfasının altında; menü, alt bölüm ve üst bölüm "Bütün sayfalar" altında', () => {
    assert.deepEqual(only({}, { pages: { hakkimizda: { visible: false } } }), { at: 'Hakkımızda › Sayfa ayarları', kind: 'changed', what: 'Görünürlük', before: 'Görünüyor', after: 'Gizli' });
    assert.equal(only({}, { pages: { blog: { visible: true, seoTitle: 'Rehber' } } }).at, 'Blog / Rehber › Google ve paylaşım görünümü');
    const link = only({ navigation: nav('Satilik') }, { navigation: [{ ...nav('Satilik')[0], href: '/iletisim' }] });
    assert.deepEqual([link.at, link.what, link.before, link.after], ['Bütün sayfalar › Menü', '“Satilik” menü öğesi, bağlantı', 'Satılık ilanlar', 'İletişim']);
    assert.deepEqual(only({}, { header: { sticky: false } }), { at: 'Bütün sayfalar › Üst bölüm', kind: 'changed', what: 'Kaydırınca yerinde kalma', before: 'Açık', after: 'Kapalı' });
    assert.deepEqual(rows(diff({}, { header: { cta: { label: 'Değer öğren', href: '/degerleme' } } })).map((c) => [c.kind, c.what, c.after]), [
      ['added', 'Çağrı düğmesinin yazısı', 'Değer öğren'],
      ['added', 'Çağrı düğmesinin bağlantısı', 'Değerleme talebi'],
    ]);
    const child = { id: 'c', label: 'Daire', href: '/satilik-daire', visible: true };
    assert.deepEqual(only({ navigation: nav('Satilik') }, { navigation: [{ ...nav('Satilik')[0], children: [child] }] }), {
      at: 'Bütün sayfalar › Menü',
      kind: 'added',
      what: '“Satilik” altındaki “Daire”',
      after: 'Satılık daireler',
    });
  });

  test('tasarım, renk ve yazı tipi seçenekleri kimlikle değil adıyla yazılır', () => {
    const d = rows(
      diff(
        { theme: 'klasik', colors: { mode: 'brand' } },
        { theme: 'marble', colors: { mode: 'custom', preset: 'corporate-navy', tokens: { primary: '#0000ff' } }, typography: { heading: 'playfair' }, style: { hero: 'split', origin: { siteType: 'real-estate-office', family: 'klasik-guven' }, slots: { gallery: 'grid', interactions: ['image-reveal'] } } },
      ),
    );
    const by = Object.fromEntries(d.map((c) => [c.what, c.after]));
    assert.equal(by['Tema'], 'Marble');
    assert.equal(by['Tasarım ailesi'], 'Klasik Güven');
    assert.equal(by['Ana sayfa karşılama alanı düzeni'], 'Bölünmüş');
    assert.equal(by['Hazır palet'], 'Kurumsal Lacivert');
    assert.equal(by['Ana renk'], '#0000ff');
    assert.equal(by['Galeri'], 'Numaralı galeri');
    assert.equal(by['Hareketli ayrıntılar'], 'Görsel yüklenince yumuşak beliriş');
    assert.match(by['Başlık yazı tipi'], /^Playfair/);
  });
});

describe('SF-02: taşındı', () => {
  test('sondaki öğe başa alınınca yalnız o taşınır', () => {
    const d = only({ navigation: nav('A', 'B', 'C', 'D') }, { navigation: nav('D', 'A', 'B', 'C') });
    assert.deepEqual(d, { at: 'Bütün sayfalar › Menü', kind: 'moved', what: '“D” menü öğesi', before: '4. sıra', after: '1. sıra' });
  });

  test('ilk öğe silinince kalanlar taşınmış sayılmaz; taşınıp değişen öğe iki satırdır', () => {
    assert.equal(only({ navigation: nav('A', 'B', 'C') }, { navigation: nav('B', 'C') }).kind, 'removed');
    const [a, b, c] = nav('A', 'B', 'C');
    const both = rows(diff({ navigation: [a, b, c] }, { navigation: [{ ...c, label: 'Yeni' }, a, b] }));
    assert.deepEqual(both.map((x) => x.kind), ['moved', 'changed']);
  });

  test('kimlik değişse de aynı bölüm ve aynı bağlantı eşlenir; aynı kimlik iki kez geçse de çökmez', () => {
    assert.equal(diff({ home: home(sec('x1', 'hero')) }, { home: home(sec('x2', 'hero')) }).total, 0);
    assert.equal(diff({ navigation: nav('A') }, { navigation: [{ ...nav('A')[0], id: 'yeni' }] }).total, 0);
    const twice = [...nav('A'), { ...nav('B')[0], id: 'a' }];
    assert.equal(diff({ navigation: twice }, { navigation: twice }).total, 0);
    assert.equal(only({ navigation: twice }, { navigation: nav('A') }).what, '“B” menü öğesi');
  });
});

describe('SF-03: varsayılanlar', () => {
  test('hiç kaydedilmemiş bölüm ile varsayılanı aynen kaydedilmiş bölüm arasında fark yok', () => {
    const saved = { navigation: defaultNavigation(), home: { sections: DEFAULT_HOME_SECTIONS }, header: { sticky: true, height: 'regular' }, footer: { showHours: true }, pages: { blog: { visible: true, title: '' } }, typography: {}, style: { slots: { gallery: 'standard' } } };
    assert.deepEqual(diff({}, saved), { pages: [], total: 0, brandCompared: true });
    assert.equal(diff(saved, {}).total, 0);
  });

  test('varsayılan menüden bir öğe silinince yalnız o öğe görünür', () => {
    const d = only({}, { navigation: defaultNavigation().filter((i) => i.href !== '/bolgeler') });
    assert.deepEqual([d.kind, d.what], ['removed', '“Bölgeler” menü öğesi']);
  });
});

describe('SF-04: marka', () => {
  test('taslaktaki bekleyen marka değişikliği yayındakiyle karşılaştırılır; boşaltılamayan alan boş sayılmaz', () => {
    const d = rows(diffSiteVersions(currentSnapshot({}, SETTINGS), currentSnapshot({ brand: { phone: '0312 111 11 11', hero_title: 'Merhaba', display_name: '' } }, SETTINGS)));
    assert.deepEqual(d, [
      { at: 'Ana sayfa › Karşılama alanı (arama)', kind: 'added', what: 'Ana sayfa başlığı (site ayarı)', after: 'Merhaba' },
      { at: 'Bütün sayfalar › İletişim bilgileri', kind: 'changed', what: 'Telefon', before: '0312 000 00 00', after: '0312 111 11 11' },
    ]);
  });

  test('ofis ayarındaki başlık ile karşılama bölümünün kendi başlığı ayrı adla yazılır; bölümünki öncelikliyse söylenir', () => {
    const v = (brand, own) => ({ brand: { ...BRAND, ...brand }, home: home(sec('hero', 'hero', own)) });
    const both = rows(diff(v({ hero_title: 'x', hero_subtitle: 'k' }, { title: 'q' }), v({ hero_title: 'y', hero_subtitle: 'm' }, { title: 'z' })));
    assert.deepEqual(both.map((c) => [c.what, c.before, c.after, c.note]), [
      ['Ana sayfa başlığı (site ayarı)', 'x', 'y', 'Karşılama alanında bu değil, bölümün kendi başlığı gösterilir.'],
      ['Ana sayfa alt başlığı (site ayarı)', 'k', 'm', undefined],
      ['Başlık', 'q', 'z', undefined],
    ]);
    const sub = only(v({ hero_subtitle: 'k' }, { description: 'd' }), v({ hero_subtitle: 'm' }, { description: 'd' }));
    assert.equal(sub.note, 'Karşılama alanında bu değil, bölümün kendi açıklaması gösterilir.');
  });

  test('görsel, konum ve doğrulama kodu yalnız "değişti" der; iki koordinat tek satırdır', () => {
    const d = rows(diff({ brand: { ...BRAND, logo_url: 'org/a/logo-1.png', office_latitude: 39.9, office_longitude: 32.8 } }, { brand: { ...BRAND, logo_url: 'org/a/logo-2.png', office_latitude: 40, office_longitude: 33, google_site_verification: 'gizli-kod' } }));
    assert.deepEqual(d.map((c) => [c.what, c.kind]), [['Logo', 'changed'], ['Haritadaki ofis konumu', 'changed'], ['Google doğrulama kodu', 'added']]);
    assert.doesNotMatch(JSON.stringify(d), /logo-|gizli-kod|39\.9/);
  });

  test('çalışma saatleri okunur biçimde yazılır', () => {
    const hours = (closes) => ({ brand: { ...BRAND, opening_hours: [{ days: ['mo', 'tu', 'we'], opens: '09:00', closes }] } });
    const d = only(hours('18:00'), hours('19:00'));
    assert.deepEqual([d.what, d.before, d.after], ['Çalışma saatleri', 'Pzt–Çar 09:00–18:00', 'Pzt–Çar 09:00–19:00']);
  });

  test('o sürümde hiç saklanmamış alan "silindi" sayılmaz; markası olmayan sürüm ayrıca bildirilir', () => {
    assert.equal(diff({ brand: { display_name: 'Ofis' } }, {}).total, 0);
    const old = diffSiteVersions(revisionSnapshot({ theme: 'klasik' }), revisionSnapshot({ theme: 'klasik', brand: BRAND }));
    assert.deepEqual([old.total, old.brandCompared], [0, false]);
  });
});

describe('SF-05: tanınmayan içerik', () => {
  const generic = (d) => {
    const list = rows(d);
    assert.equal(list.length, 1, JSON.stringify(list));
    assert.deepEqual([list[0].kind, list[0].what, list[0].before, list[0].after], ['changed', 'Başka bir ayar', undefined, undefined]);
    return list[0].at;
  };

  test('bilinmeyen bölüm, bilinmeyen alan, bilinmeyen seçenek ve bozuk değer genel ifadeyle bildirilir', () => {
    assert.equal(generic(diff({}, { yeni_modul: { apiKey: 'x' } })), 'Bütün sayfalar › Diğer ayarlar');
    assert.equal(generic(diff({ header: { gizliAlan: 1 } }, { header: { gizliAlan: 2 } })), 'Bütün sayfalar › Üst bölüm');
    assert.equal(generic(diff({ theme: 'klasik' }, { theme: 'gelecek-tema' })), 'Bütün sayfalar › Tasarım');
    assert.equal(generic(diff({}, { home: 'bozuk' })), 'Ana sayfa › Bölümler');
    assert.equal(generic(diff({}, { pages: { yeni_sayfa: { visible: true } } })), 'Bütün sayfalar › Sayfa ayarları');
    assert.equal(generic(diff({}, { brand: { ...BRAND, yeni_alan: 'x' } })), 'Bütün sayfalar › Diğer ayarlar');
  });

  test('bilinmeyen alanı olan öğe yer değiştirince alan değişmiş sayılmaz', () => {
    const [a, b] = nav('A', 'B');
    const d = rows(diff({ navigation: [{ ...a, ek: 1 }, b] }, { navigation: [b, { ...a, ek: 1 }] }));
    assert.deepEqual(d.map((c) => c.kind), ['moved']);
  });

  test('bozuk belge çökmez', () => {
    for (const bad of [null, undefined, [], 'x', 5, { brand: [], home: null, navigation: {} }]) {
      assert.doesNotThrow(() => diffSiteVersions(revisionSnapshot(bad), revisionSnapshot({})));
      assert.doesNotThrow(() => diffSiteVersions(currentSnapshot(bad, SETTINGS), revisionSnapshot({})));
    }
  });
});

/** Şemanın izin verdiği en büyük belge */
function largest(v) {
  const t = (n) => `${v} ${'ş'.repeat(n)}`.slice(0, n);
  const leaf = (id) => ({ id, label: t(40), href: `/${v}/${id}`, visible: true });
  return {
    navigation: Array.from({ length: 12 }, (_, i) => ({ ...leaf(`n${i}`), children: Array.from({ length: 12 }, (_, j) => leaf(`n${i}-${j}`)) })),
    home: home(...Array.from({ length: 20 }, (_, i) => sec(`s${i}`, 'text', { eyebrow: t(40), title: t(120), description: t(400), body: t(4000), ctaLabel: t(40), ctaHref: `/${v}` }))),
    footer: { columns: Array.from({ length: 4 }, (_, i) => ({ id: `c${i}`, title: t(40), links: Array.from({ length: 12 }, (_, j) => leaf(`l${j}`)) })), about: t(300), copyright: t(160) },
    pages: Object.fromEntries(['hakkimizda', 'hizmetlerimiz', 'iletisim', 'degerleme', 'blog', 'bolgeler'].map((k) => [k, { visible: true, title: t(80), seoTitle: t(70), seoDescription: t(200), ogTitle: t(90), ogDescription: t(200) }])),
  };
}

describe('SF-06: büyük sürüm', () => {
  test('her alanı değişmiş en büyük belge: bütün değişiklikler, bir saniyeden kısa', () => {
    const [a, b] = [largest('a'), largest('b')];
    const start = performance.now();
    const d = diff(a, b);
    const ms = performance.now() - start;
    // menü 12×13×2 + ana sayfa 20×6 + alt bölüm 4×(1 + 12×2) + 2 + sayfalar 6×5
    assert.equal(d.total, 312 + 120 + 102 + 30);
    assert.ok(ms < 1000, `${Math.round(ms)} ms`);
    assert.ok(JSON.stringify(d).length < 500_000);
  });

  test('uzun metinde yalnız değişen kısım; harf ortasından kesilmez', () => {
    const body = (word) => `${'Giriş cümlesi. '.repeat(100)}${word}${' Son cümle.'.repeat(100)}`;
    const d = only({ home: home(sec('m', 'text', { body: body('eski') })) }, { home: home(sec('m', 'text', { body: body('yeni') })) });
    assert.match(d.before, /^….*eski.*…$/);
    assert.match(d.after, /^….*yeni.*…$/);
    assert.ok(d.before.length < 300);
    const emoji = only({ home: home(sec('m', 'text', { body: `${'🏠'.repeat(300)}a` })) }, { home: home(sec('m', 'text', { body: `${'🏠'.repeat(301)}b` })) });
    for (const s of [emoji.before, emoji.after]) assert.ok(s.isWellFormed(), 'yarım harf');
  });

  const bodyDiff = (a, b) => only({ home: home(sec('m', 'text', { body: a })) }, { home: home(sec('m', 'text', { body: b })) });

  test('uzun metinde birbirinden uzak değişikliklerin hepsi görünür', () => {
    const body = (tel, mid, adr) => `Telefon ${tel}. ${'Orta kısım cümlesi. '.repeat(60)}${mid}${'Orta kısım cümlesi. '.repeat(60)}Adres ${adr}.`;
    const two = bodyDiff(body('111', '', 'ESKIYER'), body('222', '', 'YENIYER'));
    assert.match(two.before, /^Telefon 111\. .*….*Adres ESKIYER\.$/);
    assert.match(two.after, /^Telefon 222\. .*….*Adres YENIYER\.$/);
    assert.ok(two.before.length < 400, String(two.before.length));
    // Ortaya eklenen cümle de görünür; eski tarafta aynı yer çevresiyle durur
    const three = bodyDiff(body('111', '', 'ESKIYER'), body('222', 'Hafta sonu açığız. ', 'YENIYER'));
    assert.match(three.after, /Telefon 222.*….*Hafta sonu açığız\..*….*YENIYER/);
    assert.match(three.before, /Telefon 111.*….*….*ESKIYER/);
    assert.doesNotMatch(three.before, /Hafta sonu/);
  });

  test('baştan yazılan uzun metin kesilmez; yalnız değişmeyen uzun parça kısaltılır', () => {
    const words = (p) => Array.from({ length: 300 }, (_, i) => `${p}${i}`).join(' ');
    const d = bodyDiff(words('eski'), words('yeni'));
    assert.equal(d.before, words('eski'));
    assert.equal(d.after, words('yeni'));
  });

  test('sözcük sözcük değişen 20 uzun metin de hızlı', () => {
    // 4000 karakterde en çok sözcük: eşleme tablosunun en büyük hâli
    const body = (p, q) => `${p} ${'x y '.repeat(998)}${q}`;
    const sections = (p, q) => ({ home: home(...Array.from({ length: 20 }, (_, i) => sec(`s${i}`, 'text', { title: `B${i}`, body: body(p, q) }))) });
    const start = performance.now();
    const list = rows(diff(sections('a', 'b'), sections('c', 'd')));
    const ms = performance.now() - start;
    assert.equal(list.length, 20);
    assert.ok(list.every((c) => c.before.startsWith('a ') && c.before.endsWith('b') && c.after.startsWith('c ') && c.after.endsWith('d')));
    assert.ok(ms < 2000, `${Math.round(ms)} ms`);
  });
});

describe('SF-07: okuma', () => {
  const ORG = '11111111-1111-4111-8111-111111111111';
  function fakeDb(revisions) {
    const calls = [];
    const db = {
      calls,
      rpc: () => assert.fail('karşılaştırma veritabanına yazmaya çalıştı'),
      from(table) {
        const call = { table };
        calls.push(call);
        const q = {
          select: (cols) => Object.assign(call, { cols }) && q,
          eq: (k, v) => Object.assign(call, { [k]: v }) && q,
          in: (k, v) => {
            call[k] = v;
            return Promise.resolve({ data: revisions.filter((r) => v.includes(r.version)), error: null });
          },
          maybeSingle: () => Promise.resolve({ data: { draft: { theme: 'marble' }, published: { theme: 'klasik' } }, error: null }),
        };
        return q;
      },
    };
    return db;
  }

  test('taslak ile yayındaki: sürüm tablosu okunmaz; iki eski sürüm: taslak okunmaz; hepsi ofis süzgeçli', async () => {
    const live = fakeDb([]);
    const d = await compareSiteVersions(live, ORG, SETTINGS, 'yayin', 'taslak');
    assert.deepEqual(rows(d).map((c) => [c.what, c.after]), [['Tema', 'Marble']]);
    assert.deepEqual(live.calls.map((c) => [c.table, c.organization_id]), [['site_configs', ORG]]);
    const old = fakeDb([{ version: 1, config: {} }, { version: 2, config: { theme: 'marble' } }]);
    assert.equal((await compareSiteVersions(old, ORG, SETTINGS, 1, 2)).total, 1);
    assert.deepEqual(old.calls.map((c) => [c.table, c.organization_id, c.version]), [['site_config_revisions', ORG, [1, 2]]]);
  });

  test('bulunmayan sürüm null; geçersiz site kimliği reddedilir', async () => {
    assert.equal(await compareSiteVersions(fakeDb([]), ORG, SETTINGS, 9, 'taslak'), null);
    await assert.rejects(compareSiteVersions(fakeDb([]), 'x', SETTINGS, 1, 2));
  });

  test('adres değeri: yalnız taslak, yayin ve artı tam sayı; yayındaki sürümün numarası "yayin" olur', () => {
    assert.deepEqual(['taslak', 'yayin', '3', '7'].map((v) => parseVersionRef(v, 7)), ['taslak', 'yayin', 3, 'yayin']);
    for (const bad of [undefined, '', '0', '-1', '1.5', '1 or 1=1', '99999999999', 'draft', '<b>']) assert.equal(parseVersionRef(bad, 7), null, String(bad));
  });
});

describe('SF-08: adlar ve ekran', () => {
  test('ana sayfa bölümü adları formdakiyle aynı', () => {
    const form = read('src/components/site-editor/structure-forms.tsx');
    for (const name of Object.values(HOME_SECTION_NAMES)) assert.ok(form.includes(`"${name}"`), name);
  });

  test('değerler metin olarak basılır; yeni sunucu işlemi yok', () => {
    const ui = read('src/components/site-editor/revision-compare.tsx');
    assert.doesNotMatch(ui, /dangerouslySetInnerHTML|'use client'|<form[^>]*action=\{\w*[aA]ction/);
    assert.doesNotMatch(read('src/site-editor/compare.ts'), /\.rpc\(|\.insert\(|\.update\(|\.delete\(|createServiceClient/);
  });
});
