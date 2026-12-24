/**
 * Sözlük denetimi: eksik/fazla anahtar, yer tutucu, istemciye verilen modüller, sabit metin yasağı.
 * Çalışma anında eksik anahtar Türkçe gösterilir; burada HATADIR.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cevirici, modul } from '@/i18n/cekirdek';
import { EN } from '@/i18n/en';
import { KARAY_ISTEMCI_MODULLERI, SITE_ISTEMCI_MODULLERI } from '@/i18n/istemci-moduller';
import { ceviriciSunucu, istemciSozlugu } from '@/i18n/sunucu';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const list = (dir, re) => readdirSync(`${ROOT}${dir}`, { recursive: true }).filter((f) => re.test(f)).map((f) => `${dir}/${f}`);
const read = (f) => readFileSync(`${ROOT}${f}`, 'utf8');
const slots = (v) => [...new Set((typeof v === 'string' ? [v] : Object.values(v)).flatMap((s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1])))].sort();
/** İngilizce metinde bilerek Türkçe harf taşıyan değerler (dilin kendi adı, özel ad): 'modül:anahtar' */
const TURKCE_HARF_IZINLI = new Set(['taksonomi/katalog:ozellik.banliyo', 'ortak/tema-onizleme:yer']); // Başkentray: hattın adı · Çankaya: ilçe adı

/** Bir modülün bütün kusurları (deneme verisiyle de sınanır: denetim gerçekten yakalıyor mu) */
function kusurlar(m, en) {
  if (!en) return [`${m.ad}: İngilizce kayıt yok`];
  const bad = [];
  for (const k of Object.keys(m.tr)) if (!(k in en)) bad.push(`${m.ad}:${k} eksik`);
  for (const [k, v] of Object.entries(en)) {
    if (!(k in m.tr)) bad.push(`${m.ad}:${k} fazla`);
    else if (slots(v).join() !== slots(m.tr[k]).join()) bad.push(`${m.ad}:${k} yer tutucu farklı`);
    for (const s of typeof v === 'string' ? [v] : Object.values(v)) {
      if (!s.trim()) bad.push(`${m.ad}:${k} boş`);
      if (/[çğıöşüÇĞİÖŞÜ]/.test(s) && !TURKCE_HARF_IZINLI.has(`${m.ad}:${k}`)) bad.push(`${m.ad}:${k} Türkçe harf`);
    }
    if (typeof m.tr[k] === 'object' && !slots(m.tr[k]).includes('n')) bad.push(`${m.ad}:${k} çoğulda {n} yok`);
  }
  return bad;
}

const trFiles = list('src/i18n/tr', /\.ts$/);
const modules = [];
for (const f of trFiles) for (const v of Object.values(await import(`@/${f.slice(4)}`))) if (v && typeof v === 'object' && 'ad' in v && 'tr' in v) modules.push([f, v]);

describe('I18N-S sözlük', () => {
  test('her Türkçe modülün İngilizcesi tam: anahtar ve yer tutucu kümeleri eşit, boş değer yok', () => {
    assert.ok(modules.length > 0);
    assert.deepEqual(modules.flatMap(([, m]) => kusurlar(m, EN[m.ad])), []);
    assert.deepEqual(Object.keys(EN).filter((ad) => !modules.some(([, m]) => m.ad === ad)), [], 'Türkçesi olmayan İngilizce modül');
  });
  test('modül adı dosya yoluyla aynı ve tekil', () => {
    for (const [f, m] of modules) assert.ok(f === `src/i18n/tr/${m.ad}.ts` || f.startsWith(`src/i18n/tr/${m.ad}/`), `${f} › ${m.ad}`);
    assert.equal(new Set(modules.map(([, m]) => m.ad)).size, modules.length);
  });
  test('denetim kusuru gerçekten yakalar', () => {
    const m = modul('deneme', { a: 'Bir', b: '{ad} geldi', c: { other: '{n} ilan' } });
    assert.deepEqual(kusurlar(m, { a: 'One', b: '{ad} arrived', c: { one: '{n} property', other: '{n} properties' } }), []);
    assert.deepEqual(kusurlar(m, { a: ' ', b: 'arrived', d: 'x' }), ['deneme:c eksik', 'deneme:a boş', 'deneme:b yer tutucu farklı', 'deneme:d fazla']);
    assert.deepEqual(kusurlar(m, undefined), ['deneme: İngilizce kayıt yok']);
  });
});

describe('I18N-S çekirdek', () => {
  const M = modul('deneme', { a: 'Temizle', b: '{ad} için {n} ilan', c: { other: '{n} ilan' } });
  const en = { a: 'Clear', c: { one: '{n} property', other: '{n} properties' } };
  test('İngilizce karşılık; yoksa Türkçe', () => {
    const t = cevirici(M, 'en', en);
    assert.equal(t('a'), 'Clear');
    assert.equal(t('b', { ad: 'Etimesgut', n: 2 }), 'Etimesgut için 2 ilan');
    assert.deepEqual([0, 1, 2].map((n) => t('c', { n })), ['0 properties', '1 property', '2 properties']);
    assert.equal(cevirici(M, 'en', undefined)('a'), 'Temizle');
  });
  test('Türkçede çeviri verilse de Türkçe', () => {
    assert.equal(cevirici(M, 'tr', en)('a'), 'Temizle');
    assert.equal(cevirici(M, 'tr', en)('c', { n: 1 }), '1 ilan');
  });
  test('sunucu çevirici kayıttan okur; istemci sözlüğü yalnız istenen modülleri taşır', () => {
    const [, m] = modules[0];
    const k = Object.keys(m.tr)[0];
    assert.equal(ceviriciSunucu(m, 'en')(k), EN[m.ad][k]);
    assert.equal(ceviriciSunucu(m, 'tr')(k), m.tr[k]);
    assert.deepEqual(Object.keys(istemciSozlugu([m, M])), [m.ad]);
  });
});

/** Yalnız panelde çizilen ortak dosya; panel listeleri i18n-panel.test.mjs'te denetlenir (tema önizlemesi: panel ve karays.com, i18n-karay.test.mjs) */
const PANEL_DISI = new Set(['src/components/common/panel-error.tsx', 'src/components/domains/domain-manager.tsx', 'src/components/site-editor/family-filters.tsx']);

describe('I18N-S sınırlar', () => {
  const src = list('src', /\.tsx?$/);
  test("sunucu.ts ve istemci.ts '#i18n' için aynı adları verir", () => {
    const names = (f) => [...read(f).matchAll(/^export (?:const|function) (useT|useLocale|getT)\b/gm)].map((m) => m[1]).sort();
    assert.deepEqual(names('src/i18n/sunucu.ts'), ['getT', 'useLocale', 'useT']);
    assert.deepEqual(names('src/i18n/istemci.ts'), names('src/i18n/sunucu.ts'));
  });
  test('İngilizce kaydı yalnız sunucu.ts içe aktarır (istemci paketine girmez)', () => {
    const users = src.filter((f) => !f.startsWith('src/i18n/en/') && /from '@\/i18n\/en(\/|')/.test(read(f)));
    assert.deepEqual(users, ['src/i18n/sunucu.ts']);
    assert.match(read('src/i18n/sunucu.ts'), /^import 'server-only';/);
  });
  test("'use client' dosyasında kullanılan her modül istemci listesindedir", () => {
    // karays.com kendi listesini verir (app/karay/layout.tsx)
    const [given, karay] = [SITE_ISTEMCI_MODULLERI, KARAY_ISTEMCI_MODULLERI].map((l) => new Set(l.map((m) => m.ad)));
    const missing = src
      .filter((f) => /^'use client';/m.test(read(f)) && !/^src\/(app\/(admin|platform)|components\/(admin|platform|presentation|site-editor|panel))\//.test(f) && !PANEL_DISI.has(f))
      .flatMap((f) => [...read(f).matchAll(/from '@\/i18n\/tr\/([\w/-]+)'/g)].map((m) => [f, m[1]]))
      .filter(([f, ad]) => !(f.startsWith('src/components/karay/') || f.startsWith('src/theme-engine/') ? karay : given).has(ad));
    assert.deepEqual(missing, []);
  });
  test("'use client' dosyasından ulaşılan ortak bileşen ve kancaların modülleri de istemci listesindedir", () => {
    const set = new Set(src);
    const file = (s) => [`src/${s}.ts`, `src/${s}.tsx`, `src/${s}/index.ts`].find((f) => set.has(f));
    const imports = (code) => [...code.matchAll(/(?:^|\n)(?:import|export)(?! type)[^;]*?from '(?:@\/|#(?=i18n\/))([^']+)'/g)].map((m) => file(m[1])).filter(Boolean);
    const seen = new Set(src.filter((f) => /^'use client';/m.test(read(f)) && !/^src\/(theme-engine\/preview|app\/(admin|platform|karay)|components\/(admin|platform|presentation|karay|site-editor|panel))\//.test(f) && !PANEL_DISI.has(f)));
    for (const f of seen) if (!/^'use server';/m.test(read(f))) imports(read(f)).forEach((x) => seen.add(x));
    assert.ok(seen.has('src/components/ui/form-controls.tsx'), 'ortak bileşene ulaşıldı');
    const given = new Set(SITE_ISTEMCI_MODULLERI.map((m) => m.ad));
    const missing = [...seen]
      .filter((f) => /\b(useT|getT)\(/.test(read(f).replace(/\/\*[\s\S]*?\*\//g, '')) && !f.startsWith('src/i18n/') && !f.startsWith('src/components/panel/'))
      .flatMap((f) => [...read(f).matchAll(/from '(?:@\/|#)i18n\/tr\/([\w/-]+)'/g)].map((m) => [f, m[1]]))
      .filter(([, ad]) => !given.has(ad));
    assert.deepEqual(missing, []);
  });
  test('Türkçe sayfada sağlayıcı çizilmez (sözlük verisi eklenmez)', () => {
    assert.match(read('src/app/t/[tenant]/layout.tsx'), /locale === 'tr' \? \(\s*content\s*\) : \(\s*<DilSaglayici/);
  });
  test('taşınan dosyalarda sözlük dışı sabit metin yok (scripts/i18n-say.mjs --yasak)', () => {
    const paths = list('src/i18n/tasinan', /(?<!istisnalar)\.json$/).flatMap((f) => JSON.parse(read(f)).metin);
    for (const p of paths) assert.ok(src.some((f) => f === p || f.startsWith(`${p}/`)), `yol yok: ${p}`);
    if (paths.length) execFileSync('node', [`${ROOT}scripts/i18n-say.mjs`, ROOT, '--yasak', ...paths], { stdio: 'pipe' });
  });
});
