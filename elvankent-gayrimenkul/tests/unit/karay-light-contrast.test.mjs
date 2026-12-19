/**
 * karays.com (APEX + SIGNATURE, 2027) renk kontrastı: WCAG AA küçük metin (>= 4,5:1, 12-13 px notlar dahil). Jetonlar karay.css'ten
 * okunur ve çözülür; her metin/zemin çifti açıkça listelenir (lacivert bantlar ve mavi hero dahil). Sayfa koyu temaya geçmez; ham hex
 * ve saydam beyaz metin yoktur. 17.12.2026: D "Gün Işığı" çiftleri APEX jetonlarıyla değiştirildi; oyun alanı ve kadastro haritası
 * (tarama payı) kalktığı için o denetimler kaldırıldı.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const css = read('src/app/karay/karay.css').replace(/\/\*[\s\S]*?\*\//g, '');
const dir = new URL('../../src/components/karay/', import.meta.url);

/** --ky-* jetonları (yalnızca ilk .karay-site bloğu) -> hex */
function tokens() {
  const block = css.slice(css.indexOf('.karay-site {'), css.indexOf('color-scheme: light;'));
  const raw = new Map([...block.matchAll(/(--ky-[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  const resolve = (name, depth = 0) => {
    const v = raw.get(name);
    assert.ok(v !== undefined, `${name} tanımlı değil`);
    const ref = v.match(/^var\((--ky-[\w-]+)\)$/);
    if (ref) {
      assert.ok(depth < 6, `${name}: döngü`);
      return resolve(ref[1], depth + 1);
    }
    return v;
  };
  return { raw, hex: (name) => { const v = resolve(name); assert.match(v, /^#[0-9a-f]{6}$/i, `${name} = ${v}`); return v.toLowerCase(); } };
}
const { hex } = tokens();

const lum = (h) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** Hero kartının ışık lekesi: marka-2 rengi, mavi zemin üstünde bu payla karışır (karay.css .ky-hero__card::before) */
const GLOW = Number(css.match(/color-mix\(in srgb, var\(--ky-brand-2\) (\d+)%, transparent\), transparent 70%\)/)?.[1]) / 100;
const mix = (a, b, wa) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * wa + parseInt(b.slice(i, i + 2), 16) * (1 - wa)).toString(16).padStart(2, '0')).join('');

describe('karays.com (APEX + SIGNATURE): metin/zemin çiftleri >= 4,5:1', () => {
  // [metin jetonu, zemin jetonu, nerede kullanılır]
  const PAIRS = [
    ['ink', 'bg', 'gövde, başlıklar'],
    ['ink', 'bg-2', 'açık gri bölüm'],
    ['ink', 'bg-3', 'hero sahnesi'],
    ['ink-2', 'bg', 'ikincil metin, açıklama'],
    ['ink-2', 'bg-2', 'ikincil metin (açık gri bölüm)'],
    ['ink-2', 'bg-3', 'ikincil metin (hero sahnesi)'],
    ['ink-2', 'sunk', 'rol hapı, sakin yol etiketi'],
    ['ink-3', 'bg', 'not, küçük açıklama'],
    ['ink-3', 'bg-2', 'not (açık gri bölüm)'],
    ['ink-3', 'bg-3', 'hero notu'],
    ['ink-3', 'sunk', 'devre dışı düğme'],
    ['brand', 'bg', 'bağlantı, üst etiket'],
    ['brand', 'bg-2', 'üst etiket (açık gri bölüm)'],
    ['brand', 'brand-soft', 'simge kutusu'],
    ['brand-ink', 'bg-2', 'paket rozeti, rol hapı'],
    ['brand-ink', 'brand-soft', 'yol etiketi, tema özelliği'],
    ['on-brand', 'brand', 'birincil düğme, seçili tema, mavi hero'],
    ['on-brand', 'brand-hover', 'düğme hover'],
    ['on-brand', 'brand-deep', 'mavi hero geçişinin koyu ucu'],
    ['on-brand-2', 'brand', 'hero etiketi ve açıklaması'],
    ['on-brand', 'navy', 'lacivert bant başlığı, kurulum numarası'],
    ['on-navy', 'navy', 'lacivert bant metni'],
    ['on-navy-2', 'navy', 'lacivert bant açıklaması'],
    ['on-navy-2', 'navy-2', 'ekran görüntüsü notu'],
    ['on-navy-3', 'navy', 'iletişim etiketi'],
    ['brand-2', 'navy', 'lacivert bant üst etiketi'],
    ['live', 'live-soft', 'Canlı rozeti'],
    ['warn', 'warn-soft', 'Taslak rozeti, yasal taslak notu'],
    ['info', 'info-soft', 'Önizleme rozeti'],
    ['danger', 'danger-soft', 'hata mesajı'],
    ['danger', 'bg', 'hata'],
    ['ink', 'danger-soft', 'hatalı alan metni'],
  ];
  for (const [fg, bg, what] of PAIRS) {
    test(`${fg} / ${bg} (${what})`, () => {
      const r = ratio(hex(`--ky-${fg}`), hex(`--ky-${bg}`));
      assert.ok(r >= 4.5, `${fg} ${hex(`--ky-${fg}`)} / ${bg} ${hex(`--ky-${bg}`)} = ${r.toFixed(2)}`);
    });
  }
  test('hero ışık lekesi CSS dosyasından okunur ve küçüktür', () => assert.ok(GLOW > 0 && GLOW <= 0.12, `${GLOW}`));
  test('hero metni ışık lekesinin en açık noktasında da >= 4,5:1', () => {
    const worst = mix(hex('--ky-brand-2'), hex('--ky-brand'), GLOW);
    for (const fg of ['--ky-on-brand', '--ky-on-brand-2']) assert.ok(ratio(hex(fg), worst) >= 4.5, `${fg}: ${ratio(hex(fg), worst).toFixed(2)}`);
  });
  test('odak halkası ve çizgiler: odak rengi beyazda >= 3:1 (WCAG 1.4.11)', () => {
    assert.ok(ratio(hex('--ky-focus'), hex('--ky-bg')) >= 3);
    assert.ok(ratio(hex('--ky-focus'), hex('--ky-bg-2')) >= 3);
    // mavi ve lacivert zeminde odak halkası beyaz (karay.css): beyaz / mavi ve beyaz / lacivert >= 3
    assert.ok(ratio(hex('--ky-on-brand'), hex('--ky-brand')) >= 3);
    assert.ok(ratio(hex('--ky-on-brand'), hex('--ky-navy')) >= 3);
    assert.match(css, /\.ky-hero__card :focus-visible \{ outline-color: var\(--ky-on-brand\); \}/);
    assert.match(css, /\.ky-sec--navy :focus-visible \{ outline-color: var\(--ky-on-brand\); \}/);
  });
});

describe('KARAYS açık tasarım: koyu bölüm, ham hex ve saydam beyaz metin yok', () => {
  const sources = [
    ['page.tsx', read('src/app/karay/page.tsx')],
    ...readdirSync(dir).filter((f) => /\.tsx$/.test(f)).map((f) => [f, readFileSync(new URL(f, dir), 'utf8')]),
  ].map(([n, s]) => [n, s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')]);

  test('page.tsx ve bileşen .tsx dosyalarında ham #hex yok (renkler jetonlardan)', () => {
    for (const [name, src] of sources) assert.doesNotMatch(src, /#[0-9a-fA-F]{6}(?![0-9a-zA-Z])|#[0-9a-fA-F]{3}(?![0-9a-zA-Z-])/, name);
  });
  test('text-white/NN, bg-[#...], ky-dark, "koyu sahne" sınıfları kullanılmaz', () => {
    for (const [name, src] of sources) {
      assert.doesNotMatch(src, /text-white\/\d|bg-white\/\d|text-\[#|bg-\[#|ky-dark|ky-mesh|ky-noise/, name);
    }
    assert.doesNotMatch(css, /\.ky-dark|ky-mesh|ky-noise/);
  });
  test('CSS: ham hex yalnızca jeton bloğunda; color: rgb(255 255 255 / a) yok', () => {
    const block = css.slice(css.indexOf('.karay-site {'), css.indexOf('color-scheme: light;'));
    const rest = css.replace(block, '');
    assert.doesNotMatch(rest, /#[0-9a-fA-F]{3,8}(?![0-9a-zA-Z-])/, 'jeton bloğu dışında ham renk');
    assert.doesNotMatch(css, /(?<![-\w])color:\s*rgb\(255 255 255/);
  });
  test('karay.css karanlık tema / data-theme içermez (karay hiç koyu olmaz)', () => {
    assert.doesNotMatch(css, /data-theme|prefers-color-scheme:\s*dark|color-scheme:\s*dark/);
  });
});
