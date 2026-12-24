/**
 * Ofis sitesi alt bilgisi (site-footer.tsx) — yarı saydam yazıların kontrastı (WCAG 1.4.3, en az 4,5:1).
 * Sorun (21.12.2026 denetimi, axe): "Doğal Yaşam" ailesi (natural-estate, footer 'brand', düzen 'contact') iletişim
 * kartlarındaki "Telefon / WhatsApp / Ofis / E-posta" etiketleri #bec9b7 / #5d774a = 2,91:1; logo alt yazısı 3,89:1.
 * Kök neden: 'brand' tonunda zemin ana renktir ve üstündeki yazı (primary-fg) yalnız >= 4,5:1 garantilidir (natural-estate
 * 6,01, premium-gold 5,03); %60–70 saydam yazı ve %8 açık kart zemini bu payı tüketir. Koyu ton (dark) için zaten >= 7:1 vardı.
 * Düzeltme: 'brand' zemini --primary-deep (ana rengin primary-fg ile >= 7:1 tonu); kart etiketleri tam opak; logo alt yazısı %80.
 * Hesap GERÇEK token üreticisiyle (siteCss) 18 palet × 3 alt bilgi tonu (dark, light, brand) için yapılır; saydam katman
 * tarayıcıdaki gibi sRGB'de zemine karıştırılır (axe'nin ölçtüğü 2,91 bu hesapla aynı çıkar: FIC-06).
 * Zemini ana renkte kalan palet (PalettePreset.brandGround: premium-gold; koyulaşınca kahverengi okunuyordu): FIC-08…10.
 * Çalıştırma: npm run test:unit
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ALT_BILGI } from '@/i18n/tr/site/alt-bilgi';
import { PALETTES, findPalette } from '@/theme-engine/palettes';
import { siteCss } from '@/theme-engine/tokens';
import { designCss } from '@/theme-engine/design-css';
import { resolveStyle } from '@/theme-engine/themes';
import { SURFACE_PATTERN_CSS } from '@/components/patterns/surface-css';
import { contrastRatio, mixHex } from '@/platform/branding/theme';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const FOOTER = 'src/components/layout/site-footer.tsx';
// Kart zemini bg-inverse-foreground/8, üzerine gelince /14 (site-footer.tsx iletişim kartları)
const CARD_TINTS = [0.08, 0.14];

function vars(id, brand = { primary_color: null, accent_color: null }, mode = 'preset', footer = 'brand') {
  const p = findPalette(id);
  const css = siteCss({ theme: 'klasik', colors: { mode, preset: id, scheme: p.scheme }, typography: {}, style: { footer } }, brand, true, 'x');
  return Object.fromEntries([...css.matchAll(/--([a-z-]+):(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));
}

/** design-css.ts FOOTER_TONE ile aynı eşleme: alt bilgi içinde --surface-inverse / --inverse-foreground */
function tones(v) {
  return {
    dark: { bg: v['surface-inverse'], fg: v['inverse-foreground'] },
    light: { bg: v['surface-muted'], fg: v.foreground },
    brand: { bg: v['primary-deep'], fg: v['primary-fg'] },
  };
}

/** fg'nin `alpha` saydamlıkla, `tint` oranında fg ile açılmış zemine bindirilmiş hâlinin kontrastı */
function ratio({ bg, fg }, alpha, tint = 0) {
  const base = tint ? mixHex(fg, bg, tint) : bg;
  return contrastRatio(mixHex(fg, base, alpha), base);
}

/** Kaynaktaki yazı (ikon değil) sınıflarında text-inverse-foreground/NN değerleri. İkonlar (size-*, aria-hidden) hariç. */
function textAlphas(src) {
  return [...src.matchAll(/className=(?:"([^"]*)"|\{[^}]*?'([^']*)')/g)]
    .map((m) => m[1] ?? m[2])
    .filter((c) => !/\bsize-\d/.test(c))
    .flatMap((c) => [...c.matchAll(/(?<![:\w-])text-inverse-foreground\/(\d+)/g)].map((x) => Number(x[1]) / 100));
}

describe('Alt bilgi brand tonu: zemin tokenı --primary-deep', () => {
  test('FIC-01 her palette --primary-deep, primary-fg ile >= 7:1; zaten yetiyorsa ana rengin kendisi (görünüm değişmez)', () => {
    for (const p of PALETTES) {
      const v = vars(p.id);
      assert.ok(v['primary-deep'], `${p.id}: --primary-deep yok`);
      assert.ok(contrastRatio(v['primary-deep'], v['primary-fg']) >= 7, `${p.id}: ${contrastRatio(v['primary-deep'], v['primary-fg']).toFixed(2)}`);
      if (contrastRatio(v.primary, v['primary-fg']) >= 7) assert.equal(v['primary-deep'], v.primary, p.id);
    }
  });

  test('FIC-01b --primary-deep yalnız brand alt bilgide yazılır; dark/light seçen sitelerin token CSS\'i aynen kalır', () => {
    for (const p of PALETTES) for (const footer of ['dark', 'light']) assert.equal(vars(p.id, undefined, 'preset', footer)['primary-deep'], undefined, `${p.id}/${footer}`);
    // tema varsayılanı brand olan tema (ör. doga) da token alır
    const doga = siteCss({ theme: 'doga', colors: { mode: 'preset', preset: 'natural-estate', scheme: 'light' }, typography: {}, style: {} }, { primary_color: null, accent_color: null }, true, 'x');
    assert.match(doga, /--primary-deep:#465e33/);
  });

  test('FIC-02 ofisin kendi ana rengi (özel renk) de >= 7:1 alır: orta tonlar, açık ve koyu renkler', () => {
    for (const primary of ['#00901b', '#3fb5a3', '#c9a45c', '#ff0000', '#777777', '#4f6b3a', '#ffd400', '#0e4d45', '#ffffff', '#000000']) {
      const v = vars('modern-green', { primary_color: primary, accent_color: null }, 'brand');
      assert.ok(contrastRatio(v['primary-deep'], v['primary-fg']) >= 7, `${primary}: ${v['primary-deep']} / ${v['primary-fg']}`);
    }
  });

  test('FIC-03 brand alt bilgi kuralı --primary-deep kullanır (token yoksa ana renk); dark ve light tonları değişmedi', () => {
    const css = (footer) => designCss('klasik', resolveStyle({ theme: 'klasik', style: { footer } }));
    assert.match(css('brand'), /\[data-site-footer='brand'\] \.site-footer\{--surface-inverse:var\(--primary-deep,var\(--primary\)\);--inverse-foreground:var\(--primary-fg\)\}/);
    assert.doesNotMatch(css('dark'), /data-site-footer/);
    assert.match(css('light'), /\[data-site-footer='light'\] \.site-footer\{--surface-inverse:var\(--surface-muted\);--inverse-foreground:var\(--foreground\);border-top:1px solid var\(--border\)\}/);
  });

  test('FIC-11 harf kutusu brand alt bilgide zeminle bütünleşir (saydam dolgu); dark/light tonu ve üst menü logosu değişmez', () => {
    const css = (footer) => designCss('klasik', resolveStyle({ theme: 'klasik', style: { footer } }));
    assert.ok(css('brand').includes("[data-site-footer='brand'] .site-footer .ftr-monogram{background:transparent}"));
    for (const footer of ['dark', 'light']) assert.doesNotMatch(css(footer), /ftr-monogram/);
    assert.match(read('src/components/brand/logo.tsx'), /<Monogram name=\{name\} className=\{size === 'footer' \? 'ftr-monogram size-11' : undefined\} \/>/);
  });
});

describe('site-footer.tsx: yarı saydam yazılar her palet × tonda >= 4,5:1', () => {
  test('FIC-04 iletişim kartı etiketleri tam opak; kart zemininde (/8) ve üzerine gelince (/14) >= 4,5:1', () => {
    const src = read(FOOTER);
    assert.deepEqual([ALT_BILGI.tr.telefon, ALT_BILGI.tr.ofis, ALT_BILGI.tr.eposta], ['Telefon', 'Ofis', 'E-posta']);
    for (const label of ["\\{t\\('telefon'\\)\\}", 'WhatsApp', "\\{t\\('ofis'\\)\\}", "\\{t\\('eposta'\\)\\}"]) {
      assert.match(src, new RegExp(`<span className="block text-\\[12px\\] font-semibold tracking-\\[0\\.12em\\] text-inverse-foreground uppercase">${label}</span>`), label);
    }
    for (const p of PALETTES)
      for (const [tone, pair] of Object.entries(tones(vars(p.id))))
        for (const tint of CARD_TINTS) assert.ok(ratio(pair, 1, tint) >= 4.5, `${p.id}/${tone}/kart %${tint * 100}: ${ratio(pair, 1, tint).toFixed(2)}`);
  });

  test('FIC-05 alt bilgideki en saydam yazı (ikonlar hariç) düz zeminde her palet × tonda >= 4,5:1', () => {
    const alphas = textAlphas(read(FOOTER));
    assert.ok(alphas.length >= 5, `yazı sınıfı bulunamadı (${alphas.length})`);
    const min = Math.min(...alphas);
    assert.ok(min >= 0.8, `alt bilgide %${min * 100} saydam yazı var`);
    for (const p of PALETTES)
      for (const [tone, pair] of Object.entries(tones(vars(p.id)))) assert.ok(ratio(pair, min) >= 4.5, `${p.id}/${tone}/%${min * 100}: ${ratio(pair, min).toFixed(2)}`);
  });

  test('FIC-06 logo (koyu zemin sürümü) alt yazısı %80; her palet × tonda >= 4,5:1', () => {
    const src = read('src/components/brand/logo.tsx');
    assert.doesNotMatch(src, /light \? 'text-inverse-foreground\/[0-7]\d'/);
    assert.equal(src.match(/light \? 'text-inverse-foreground\/80' : 'text-muted-foreground'/g)?.length, 3);
    for (const p of PALETTES)
      for (const [tone, pair] of Object.entries(tones(vars(p.id)))) assert.ok(ratio(pair, 0.8) >= 4.5, `${p.id}/${tone}: ${ratio(pair, 0.8).toFixed(2)}`);
  });

  test('FIC-07 hesap yöntemi axe ölçümüyle aynı: eski durum (zemin ana renk, etiket %60, kart %8) natural-estate = 2,91:1', () => {
    const v = vars('natural-estate');
    const old = { bg: v.primary, fg: v['primary-fg'] };
    assert.equal(mixHex(old.fg, old.bg, 0.08), '#5d774a');
    // axe kayan noktayla karıştırır, burada her kanal tamsayıya yuvarlanır: ±0,02 fark beklenir
    assert.ok(Math.abs(ratio(old, 0.6, 0.08) - 2.91) <= 0.02, ratio(old, 0.6, 0.08).toFixed(3));
    // eski logo alt yazısı (%70, düz zemin) = axe 3,89
    assert.ok(Math.abs(ratio(old, 0.7) - 3.89) <= 0.02, ratio(old, 0.7).toFixed(3));
  });
});


describe('Zemini ana renkte kalan palet (brandGround): premium-gold', () => {
  const NONE = { primary_color: null, accent_color: null };
  const css = (id, { footer = 'brand', mode = 'preset', tokens, brand = NONE } = {}) =>
    siteCss({ theme: 'klasik', colors: { mode, preset: id, scheme: findPalette(id).scheme, tokens }, typography: {}, style: { footer } }, brand, true, 'x');
  const F = 'x .site-footer.site-footer';

  test('FIC-08 yalnız premium-gold ve yalnız brand alt bilgide; özgün altın zemin, diğer 17 paletin CSS\'inde ek kural yok', () => {
    assert.deepEqual(PALETTES.filter((p) => css(p.id).includes('.site-footer')).map((p) => p.id), ['premium-gold']);
    assert.ok(css('premium-gold').includes(`${F}{--surface-inverse:var(--primary);`));
    assert.equal(vars('premium-gold').primary, '#8a6a2b');
    for (const footer of ['dark', 'light']) assert.doesNotMatch(css('premium-gold', { footer }), /site-footer/);
    // ofis ana rengi değiştirdiyse ya da kendi marka rengini kullanıyorsa istisna düşer, zemin --primary-deep olur
    assert.doesNotMatch(css('premium-gold', { mode: 'custom', tokens: { primary: '#b8860b' } }), /site-footer/);
    assert.doesNotMatch(css('premium-gold', { mode: 'brand', brand: { primary_color: '#8a6a2b', accent_color: null } }), /site-footer/);
  });

  test('FIC-09 yazı opak >= 4,5:1, ikon %80 >= 3:1; kart zemini açılmaz, üzerine gelince koyulaşır', () => {
    const c = css('premium-gold');
    const v = vars('premium-gold');
    const pair = { bg: v.primary, fg: v['primary-fg'] };
    const icon = Number(c.match(/ svg\[class\*='text-inverse-foreground\/'\]\{color:color-mix\(in srgb,var\(--inverse-foreground\) (\d+)%,transparent\)\}/)[1]) / 100;
    const hover = Number(c.match(/:hover\{background:rgb\(0 0 0\/(\.\d+)\)\}/)[1]);
    assert.match(c, /\{background:transparent;box-shadow:/);
    for (const bg of [pair.bg, mixHex('#000000', pair.bg, hover)]) {
      assert.ok(contrastRatio(pair.fg, bg) >= 4.5, `yazı ${bg}: ${contrastRatio(pair.fg, bg).toFixed(2)}`);
      assert.ok(ratio({ bg, fg: pair.fg }, icon) >= 3, `ikon ${bg}: ${ratio({ bg, fg: pair.fg }, icon).toFixed(2)}`);
    }
    // negatif kontrol: eski %8 beyaz kart dolgusu bu zeminde opak yazıyı bile düşürür
    assert.ok(ratio(pair, 1, 0.08) < 4.5);
  });

  test('FIC-10 alt bilgi desenlerindeki (kp-ftr-*) her yarı saydam yazı ve dolgu istisna kuralında kapsanır', () => {
    const c = css('premium-gold');
    const rules = Object.entries(SURFACE_PATTERN_CSS)
      .filter(([k]) => k.startsWith('footer/'))
      .flatMap(([, s]) => [...s.matchAll(/([^{}]*\.kp-ftr[^{}]*)\{([^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]]));
    const text = rules.filter(([, b]) => /(?:^|;)color:color-mix\(in oklab,var\(--inverse-foreground\)/.test(b)).map(([s]) => s);
    const fill = rules.filter(([, b]) => /(?:^|;)background:color-mix\(in oklab,var\(--inverse-foreground\)/.test(b)).map(([s]) => s);
    assert.ok(text.length >= 10 && fill.length >= 4, `${text.length}/${fill.length}`);
    // [class*='kp-ftr-'] tek sınıflı seçicileri, .kp-ftr-facts dt/dd kuralı alt öğeleri kapsar
    for (const s of text) assert.ok(/^\.kp-ftr-[a-z]+$/.test(s) || /^\.kp-ftr-facts (dt|dd)$/.test(s), `yazı kapsanmıyor: ${s}`);
    const [base, hover] = [c.match(/ :is\(([^{}]*)\)\{background:transparent/)[1].split(','), c.match(/ :is\(([^{}]*)\):hover\{background:rgb/)[1].split(',')];
    for (const s of fill) assert.ok(s.endsWith(':hover') ? hover.includes(s.slice(0, -6)) : base.includes(s), `dolgu kapsanmıyor: ${s}`);
  });

  test('FIC-12 klasik düzen telefon düğmesi üzerine gelince saydamlaşmaz (5,03:1 korunur); başka saydamlık sınıfı yok', () => {
    assert.ok(css('premium-gold').includes(`${F} [class*='hover:opacity-90']:hover{opacity:1}`));
    const files = [FOOTER, ...['editorial', 'structured', 'discovery', 'band', 'parts'].map((f) => `src/components/patterns/footer/${f}.tsx`)];
    const classes = files.flatMap((f) => read(f).match(/(?<![\w-])(?:[\w-]+:)*opacity-\d+/g) ?? []);
    assert.deepEqual([...new Set(classes)], ['hover:opacity-90']);
    // negatif kontrol: %90 saydam düğme (yazı ve dolgu zemine karışır) 4,5:1'in altında
    const v = vars('premium-gold');
    const old = [v.primary, mixHex(v['primary-fg'], v.primary, 0.9)];
    assert.ok(contrastRatio(...old) < 4.5, contrastRatio(...old).toFixed(2));
  });
});
