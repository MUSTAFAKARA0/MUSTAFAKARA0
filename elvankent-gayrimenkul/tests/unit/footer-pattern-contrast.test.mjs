/**
 * Alt bilgi DESENLERİ (kp-ftr-*: editorial, structured, discovery, band) — yarı saydam yazıların kontrastı
 * (WCAG 1.4.3, en az 4,5:1). Sorun (A11Y-02): başlık ve künye etiketleri %55, yasal satır %60, iletişim satırı %70 saydamdı;
 * açık (light) alt bilgide en kötü 3,52:1 (warm-beige).
 * Zeminler design-css.ts FOOTER_TONE ile aynıdır. 'brand' tonu yalnız zemini >= 7:1 veren --primary-deep tokenı üretiliyorsa
 * denetlenir (PR #117): bugünkü zemin (--primary) tam opak yazıya bile her palette yetmez, saydamlık tek başına düzeltemez.
 * Token geldiğinde denetim kendiliğinden açılır; yokken sonuç brand için "geçti" SAYILMAZ (FPC-03 durumu yazar).
 * Saydam katman tarayıcıdaki gibi sRGB'de zemine karıştırılır. Çalıştırma: npm run test:unit
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PALETTES } from '@/theme-engine/palettes';
import { siteCss } from '@/theme-engine/tokens';
import { surfacePatternCss } from '@/components/patterns/surface-css';
import { contrastRatio, mixHex } from '@/platform/branding/theme';

const PATTERNS = ['editorial', 'structured', 'discovery', 'band'];
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

function tones(p) {
  const css = siteCss(
    { theme: 'klasik', colors: { mode: 'preset', preset: p.id, scheme: p.scheme }, typography: {}, style: { footer: 'brand' } },
    { primary_color: null, accent_color: null },
    true,
    'x',
  );
  const v = Object.fromEntries([...css.matchAll(/--([a-z-]+):(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));
  return {
    dark: [v['surface-inverse'], v['inverse-foreground']],
    light: [v['surface-muted'], v.foreground],
    ...(v['primary-deep'] ? { brand: [v['primary-deep'], v['primary-fg']] } : {}),
  };
}

/** Yazı `alpha` saydam, zemin `tint` oranında yazı rengiyle açılmış */
function ratio([bg, fg], alpha, tint = 0) {
  const base = tint ? mixHex(fg, bg, tint) : bg;
  return contrastRatio(mixHex(fg, base, alpha), base);
}

const PCT = /color-mix\(in oklab,var\(--inverse-foreground\) (\d+)%,transparent\)/;

/** Desen CSS'indeki alt bilgi kurallarından yazı rengi yarı saydam olanlar: { seçici, alpha, tint } */
function textRules(css) {
  return [...css.matchAll(/([^{}]*\.kp-ftr[^{}]*)\{([^{}]*)\}/g)].flatMap(([, sel, body]) => {
    const color = body.match(new RegExp(`(?:^|;)color:${PCT.source}`));
    if (!color) return [];
    const bg = body.match(new RegExp(`(?:^|;)background:${PCT.source}`));
    return [{ sel: sel.trim(), alpha: Number(color[1]) / 100, tint: bg ? Number(bg[1]) / 100 : 0 }];
  });
}

describe('Alt bilgi desenleri: yarı saydam yazılar her palette (dark, light; token varsa brand) >= 4,5:1', () => {
  for (const id of PATTERNS) {
    test(`FPC-01 footer/${id}: desen CSS'indeki yazılar`, () => {
      const rules = textRules(surfacePatternCss([`footer/${id}`]));
      for (const sel of ['.kp-ftr-head', '.kp-ftr-legal', '.kp-ftr-link']) assert.ok(rules.some((r) => r.sel === sel), `${sel} okunamadı`);
      // Sosyal medya ikonu yazı değildir (1.4.11, en az 3:1)
      for (const r of rules)
        for (const p of PALETTES)
          for (const [tone, pair] of Object.entries(tones(p))) {
            const min = r.sel === '.kp-ftr-social' ? 3 : 4.5;
            const got = ratio(pair, r.alpha, r.tint);
            assert.ok(got >= min, `${id} ${r.sel} ${p.id}/${tone}: ${got.toFixed(2)}`);
          }
    });
  }

  test('FPC-02 desen bileşenlerindeki text-inverse-foreground/NN sınıfları', () => {
    let seen = 0;
    for (const f of [...PATTERNS, 'parts'])
      for (const [, n] of read(`src/components/patterns/footer/${f}.tsx`).matchAll(/(?<![:\w-])text-inverse-foreground\/(\d+)/g)) {
        seen += 1;
        for (const p of PALETTES)
          for (const [tone, pair] of Object.entries(tones(p))) {
            const got = ratio(pair, Number(n) / 100);
            assert.ok(got >= 4.5, `${f} /${n} ${p.id}/${tone}: ${got.toFixed(2)}`);
          }
      }
    assert.ok(seen >= 3, `sınıf bulunamadı (${seen})`);
  });

  test('FPC-03 kapsam: dark ve light her palette denetlenir; brand ya her palette ya hiçbirinde', (t) => {
    const all = PALETTES.map((p) => Object.keys(tones(p)));
    assert.ok(all.every((k) => k.includes('dark') && k.includes('light')));
    const brand = all.filter((k) => k.includes('brand')).length;
    assert.ok(brand === 0 || brand === PALETTES.length, `brand yalnız ${brand} palette`);
    if (!brand) t.diagnostic('brand tonu denetlenmedi: --primary-deep yok (PR #117 birleşince denetlenir)');
  });
});
