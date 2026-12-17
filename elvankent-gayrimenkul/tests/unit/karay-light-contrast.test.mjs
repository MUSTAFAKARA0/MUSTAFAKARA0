/**
 * 17.12.2026: sayfa sahibin kararıyla tek tema KOYU ("Gece") oldu; aynı çiftler koyu jetonlarla aynı katılıkta sınanır.
 * KARAYS sayfası (D "Gün Işığı") renk kontrastı: eski koyu-bölüm kontrast testinin (karays-contrast) açık tasarım karşılığı, AYNI
 * katılıkta (WCAG AA küçük metin, >= 4,5:1; 11-13 px mono etiketler dahil). Jetonlar karay.css'ten okunur ve çözülür; her metin/zemin
 * çifti açıkça listelenir. Ayrıca sayfada koyu bölüm, ham hex ve saydam beyaz metin kalmadığı doğrulanır.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const css = read('src/app/karay/karay.css').replace(/\/\*[\s\S]*?\*\//g, '');
const dir = new URL('../../src/components/karay/', import.meta.url);

/** --ky-* jetonları (yalnızca ilk .karay-site bloğu) -> hex */
function tokens() {
  const block = css.slice(css.indexOf('.karay-site {'), css.indexOf('color-scheme: dark;'));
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
/** CSS'teki taramanın tehlike rengi payı (.ky-lotb[aria-pressed] repeating-linear-gradient) */
const HATCH = Number(css.match(/var\(--ky-danger\) (\d+)%, transparent\) 7px 8px/)?.[1]) / 100;
const mix = (a, b, wa) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * wa + parseInt(b.slice(i, i + 2), 16) * (1 - wa)).toString(16).padStart(2, '0')).join('');

describe('KARAYS koyu tasarım (Gece): metin/zemin çiftleri >= 4,5:1', () => {
  // [metin jetonu, zemin jetonu, nerede kullanılır]
  const PAIRS = [
    ['ink', 'bg', 'gövde, başlıklar'],
    ['ink', 'bg-2', 'gökyüzü bölümü'],
    ['ink', 'bg-3', 'dolgu yüzey'],
    ['ink', 'surf', 'kart'],
    ['ink-2', 'bg', 'ikincil metin, lead'],
    ['ink-2', 'bg-2', 'ikincil metin (gökyüzü bölümü)'],
    ['ink-2', 'bg-3', 'ikincil metin (dolgu)'],
    ['ink-2', 'surf', 'kart metni'],
    ['ink-3', 'bg', '11-13 px mono etiketler, notlar'],
    ['ink-3', 'bg-2', 'mono etiketler (gökyüzü bölümü)'],
    ['ink-3', 'bg-3', 'rozet / dolgu üstünde etiket'],
    ['ink-3', 'surf', 'kart üstünde etiket'],
    ['brand', 'bg', 'bağlantı, vurgulu başlık sözcüğü'],
    ['brand', 'bg-2', 'vurgulu sözcük (gökyüzü)'],
    ['brand', 'brand-soft', 'seçili/hover bağlantı zemini'],
    ['brand-ink', 'bg', 'etiket (eyebrow)'],
    ['brand-ink', 'bg-2', 'etiket (gökyüzü)'],
    ['brand-ink', 'brand-soft', 'rozet'],
    ['brand-ink', 'surf', 'kart etiketi'],
    ['on-brand', 'brand', 'birincil düğme, seçili düğme, yayın parseli'],
    ['on-brand', 'brand-hover', 'düğme hover'],
    ['live', 'live-soft', 'Canlı rozeti'],
    ['live', 'bg', 'Canlı çerçeve metni'],
    ['sun-ink', 'sun-soft', 'Taslak rozeti, not kutusu'],
    ['danger', 'danger-soft', 'hata mesajı / erişim yok'],
    ['danger', 'bg', 'hata'],
    ['danger', 'surf', 'hata (kart)'],
    ['ink', 'danger-soft', 'hatalı alan metni'],
    // Vitrin 2 (16.12.2026): renk lekeleri ve çivit geçişi kaldırıldı; düz alanlar
    ['ink', 'bg-3', 'Vitrin 2: kolaj plakası, arka plaka'],
    ['ink-2', 'bg-3', 'Vitrin 2: kolaj notu'],
    ['ink-2', 'surf-2', 'Vitrin 2: pencere çubuğu, şekil altyazısı'],
    ['ink-3', 'surf-2', 'Vitrin 2: şekil altyazısı'],
    ['brand', 'surf', 'Vitrin 2: yayın kartı simgesi, hero etiketi'],
    ['brand-ink', 'brand-soft', 'Vitrin 2: simge kutusu'],
    // Gece (17.12.2026)
    ['bg', 'ink', 'Gece: beyaz birincil düğme'],
    ['bg', 'brand-ink', 'Gece: birincil düğme hover'],
    ['raw-white', 'brand-deep', 'Gece: yayın kartı (logo mavisi dolgu)'],
    ['brand-ink', 'brand-soft', 'Gece: hero etiketi'],
    ['on-brand', 'brand', 'Gece: seçili form seçeneği'],
  ];
  for (const [fg, bg, what] of PAIRS) {
    test(`${fg} / ${bg} (${what})`, () => {
      const r = ratio(hex(`--ky-${fg}`), hex(`--ky-${bg}`));
      assert.ok(r >= 4.5, `${fg} ${hex(`--ky-${fg}`)} / ${bg} ${hex(`--ky-${bg}`)} = ${r.toFixed(2)}`);
    });
  }
  test('tarama payı CSS dosyasından okunur ve küçüktür', () => assert.ok(HATCH > 0 && HATCH <= 0.15, `${HATCH}`));
  test('kesikli kadastro parseli "Erişim yok": tehlike metni taramalı (hatch) zeminde de >= 4,5:1 (en kötü karışım)', () => {
    const worst = mix(hex('--ky-danger'), hex('--ky-danger-soft'), HATCH);
    assert.ok(ratio(hex('--ky-danger'), worst) >= 4.5, `${ratio(hex('--ky-danger'), worst).toFixed(2)}`);
  });
  test('odak halkası ve çizgiler: odak rengi zeminde >= 3:1 (WCAG 1.4.11)', () => {
    assert.ok(ratio(hex('--ky-focus'), hex('--ky-bg')) >= 3);
    assert.ok(ratio(hex('--ky-focus'), hex('--ky-bg-2')) >= 3);
    assert.ok(ratio(hex('--ky-brand'), hex('--ky-bg')) >= 4.5, 'mavi zeminde metin olarak kullanılabilir');
  });
});

describe('KARAYS: ayrı koyu bölüm sınıfı, ham hex ve saydam beyaz metin yok', () => {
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
    const block = css.slice(css.indexOf('.karay-site {'), css.indexOf('color-scheme: dark;'));
    const rest = css.replace(block, '');
    assert.doesNotMatch(rest, /#[0-9a-fA-F]{3,8}(?![0-9a-zA-Z-])/, 'jeton bloğu dışında ham renk');
    assert.doesNotMatch(css, /(?<![-\w])color:\s*rgb\(255 255 255/);
  });
  test('karay.css tek temalıdır: açık/koyu geçişi (data-theme, prefers-color-scheme) yok; tema koyu (Gece, 17.12.2026)', () => {
    assert.doesNotMatch(css, /data-theme|prefers-color-scheme/);
    assert.match(css, /color-scheme: dark;/);
  });
});

describe('Oyun alanı paletleri (örnek mini site): okunur çiftler >= 4,5:1', () => {
  const src = read('src/components/karay/playground-data.ts');
  const pals = [...src.matchAll(/\{ id: '(\w+)', name: '[^']+', bg: '(#\w+)', surf: '(#\w+)', ink: '(#\w+)', ink2: '(#\w+)', pri: '(#\w+)', on: '(#\w+)', acc: '(#\w+)', line: '(#\w+)' \}/g)].map((m) => ({ id: m[1], bg: m[2], surf: m[3], ink: m[4], ink2: m[5], pri: m[6], on: m[7], acc: m[8] }));
  test('6 palet bulundu', () => assert.equal(pals.length, 6));
  for (const p of pals) {
    test(p.id, () => {
      for (const [fg, bg, what] of [[p.ink, p.bg, 'ink/bg'], [p.ink, p.surf, 'ink/surf'], [p.ink2, p.bg, 'ink2/bg'], [p.ink2, p.surf, 'ink2/surf'], [p.on, p.pri, 'on/pri'], [p.pri, p.surf, 'pri/surf (fiyat)'], [p.pri, p.bg, 'pri/bg (etiket)'], [p.ink, p.acc, 'ink/acc (Ara düğmesi)']]) {
        assert.ok(ratio(fg, bg) >= 4.5, `${p.id} ${what}: ${fg} / ${bg} = ${ratio(fg, bg).toFixed(2)}`);
      }
    });
  }
});
