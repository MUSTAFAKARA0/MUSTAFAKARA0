/**
 * "Mülk sahipleri" bandı (OwnerCtaSection, .owner-cta, bg-primary) — etiket (eyebrow) kontrastı (PR #87 O-1).
 *
 * Bant ana renk zeminindedir; etiket kendi sınıfıyla `text-primary-fg` taşır (@layer utilities). Bir temanın KATMANSIZ
 * `.eyebrow{color:…}` kuralı bu yardımcı sınıfı ezer (katmansız kural her katmanı yener). Yalın temada etiket bu yüzden
 * `--muted-foreground` rengine geçiyor ve ana renk zemininde 1,08–2,70:1 kalıyordu.
 *
 * Denetim GERÇEK çıktı üzerinden yapılır: işaretleme sınıfları bileşen kaynağından okunur, renkler ve tema kuralları
 * sitenin gerçekte aldığı CSS'ten (applyTheme: kök belirteçleri + tema/varyant/imza CSS'i) hesaplanır. Kaskad bu bant
 * için gereken ölçüde çözülür: katmansız kurallar (özgüllük, sonra sıra) > @layer utilities (öğenin kendi
 * `text-primary-fg`'si) > @layer components. Yalnız üst düzey kurallar sayılır (@media/@supports içleri renk vermez).
 *
 *  OC-01  Yalın Galeri: 18 palet (açık ve koyu izinli) + ofis marka renkleri + özel ana renk örnekleri → etiket/zemin >= 4,5:1
 *  OC-02  18 tasarım ailesinin kendi paleti ve teması → etiket/zemin >= 4,5:1
 *  OC-03  her tema × 18 palet → etiket/zemin >= 4,5:1
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CATALOG } from '@/site-factory/catalog';
import { compileDesign } from '@/site-factory/compile';
import { parseSiteConfig } from '@/site-config/schema';
import { applyTheme } from '@/theme-engine/runtime';
import { PALETTES } from '@/theme-engine/palettes';
import { THEMES } from '@/theme-engine/themes';
import { contrastRatio } from '@/platform/branding/theme';

const AA = 4.5;
const source = readFileSync(new URL('../../src/components/home/sections.tsx', import.meta.url), 'utf8');

/** Bandın ve etiketin sınıfları, bileşen kaynağından (OwnerCtaSection) */
function markup() {
  const start = source.indexOf('export function OwnerCtaSection');
  assert.ok(start > 0, 'OwnerCtaSection bulunamadı');
  const body = source.slice(start);
  const band = body.match(/className="(owner-cta[^"]*)"/);
  const eyebrow = body.match(/<p className="(eyebrow[^"]*)">/);
  assert.ok(band && eyebrow, 'bant ya da etiket işaretlemesi bulunamadı');
  const classes = (s) => new Set(s.split(/\s+/).filter(Boolean));
  return { band: classes(band[1]), eyebrow: classes(eyebrow[1]) };
}
const MARKUP = markup();

/** Yardımcı sınıfın Tailwind'de verdiği renk (@layer utilities) */
const UTILITY_COLOR = { 'text-primary-fg': 'primary-fg', 'text-foreground': 'foreground', 'text-muted-foreground': 'muted-foreground' };
const UTILITY_BG = { 'bg-primary': 'primary', 'bg-surface': 'surface', 'bg-accent': 'accent' };

/** Üst düzey kurallar: { layer, selector, decls }. @layer içi kurallar katmanlı, diğer @-blokları atlanır. */
function rules(css) {
  const out = [];
  const walk = (text, layer) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i);
      if (open < 0) break;
      const semi = text.indexOf(';', i);
      if (semi >= 0 && semi < open && text.slice(i, semi).trim().startsWith('@')) {
        i = semi + 1; // @layer a, b;
        continue;
      }
      const head = text.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      while (j < text.length && depth) {
        if (text[j] === '{') depth++;
        else if (text[j] === '}') depth--;
        j++;
      }
      const inner = text.slice(open + 1, j - 1);
      if (head.startsWith('@layer')) walk(inner, head.replace('@layer', '').trim());
      else if (!head.startsWith('@')) out.push({ layer, selector: head, decls: inner });
      i = j;
    }
  };
  walk(css, null);
  return out;
}

/** Basit seçici eşleyici: soy birleştiricisi (boşluk), sınıf, öznitelik ve etiket. Diğer biçimler eşleşmez sayılır. */
function compoundMatches(compound, node) {
  if (/[:>+~*]/.test(compound)) return false;
  const parts = compound.match(/\[[^\]]+\]|\.[\w-]+|^[a-z][\w-]*/g) ?? [];
  if (parts.join('') !== compound) return false;
  return parts.every((p) => {
    if (p.startsWith('.')) return node.classes.has(p.slice(1));
    if (p.startsWith('[')) {
      const m = p.match(/^\[([\w-]+)(?:=['"]?([^'"\]]*)['"]?)?\]$/);
      if (!m) return false;
      return m[2] === undefined ? m[1] in node.attrs : node.attrs[m[1]] === m[2];
    }
    return node.tag === p;
  });
}
function selectorMatches(selector, chain) {
  const compounds = selector.trim().split(/\s+/);
  const el = chain[chain.length - 1];
  if (!compoundMatches(compounds[compounds.length - 1], el)) return false;
  let k = chain.length - 2;
  for (let c = compounds.length - 2; c >= 0; c--) {
    while (k >= 0 && !compoundMatches(compounds[c], chain[k])) k--;
    if (k < 0) return false;
    k--;
  }
  return true;
}
const specificity = (selector) => {
  const s = selector.trim();
  return (s.match(/\[[^\]]+\]|\.[\w-]+/g) ?? []).length * 1000 + (s.match(/(^|\s)[a-z][\w-]*/g) ?? []).length;
};

/** Öğenin bir özelliği için kazanan değer: katmansız > öğenin yardımcı sınıfı (utilities) > components */
function resolve(css, chain, prop, utility) {
  let best = null;
  rules(css).forEach((r, order) => {
    if (r.layer) return; // katmanlı tema kuralları öğenin kendi yardımcı sınıfına (utilities) yenilir
    const m = r.decls.match(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`));
    if (!m) return;
    for (const sel of r.selector.split(',')) {
      if (!selectorMatches(sel, chain)) continue;
      const spec = specificity(sel);
      if (!best || spec > best.spec || (spec === best.spec && order >= best.order)) best = { spec, order, value: m[1].trim(), rule: `${sel}{${prop}:${m[1].trim()}}` };
    }
  });
  if (best) return best;
  const el = chain[chain.length - 1];
  const u = [...el.classes].find((c) => utility[c]);
  return u ? { value: `var(--${utility[u]})`, rule: `.${u} (@layer utilities)` } : null;
}

function rootVars(css) {
  const root = css.match(/html:root\{([^}]*)\}/);
  assert.ok(root, 'kök belirteçleri bulunamadı');
  return Object.fromEntries([...root[1].matchAll(/--([a-z-]+):(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2].toLowerCase()]));
}
const hexOf = (value, vars) => {
  const m = value.match(/^var\(--([a-z-]+)\)$/);
  return m ? vars[m[1]] : /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : undefined;
};

/** Etiket rengi / etiketin gerçek zemini (etiket kendi zeminini almıyorsa bandın bg-primary'si) */
export function ownerCtaEyebrow(input, brand = { primary_color: null, accent_color: null }, darkAllowed = false) {
  const applied = applyTheme(input, brand, darkAllowed);
  const vars = rootVars(applied.css);
  const rootNode = { tag: 'div', classes: new Set(), attrs: applied.attributes };
  const section = { tag: 'section', classes: new Set(['container-page']), attrs: {} };
  const band = { tag: 'div', classes: MARKUP.band, attrs: {} };
  const col = { tag: 'div', classes: new Set(), attrs: {} };
  const p = { tag: 'p', classes: MARKUP.eyebrow, attrs: {} };
  const color = resolve(applied.css, [rootNode, section, band, col, p], 'color', UTILITY_COLOR);
  const ownBg = resolve(applied.css, [rootNode, section, band, col, p], 'background(?:-color)?', {});
  const bandBg = resolve(applied.css, [rootNode, section, band], 'background(?:-color)?', UTILITY_BG);
  const bg = ownBg ?? bandBg;
  const fg = hexOf(color.value, vars);
  const back = hexOf(bg.value, vars);
  assert.ok(fg && back, `renk çözülemedi: ${color.value} / ${bg.value}`);
  return { ratio: contrastRatio(fg, back), fg, bg: back, rule: color.rule };
}

const BRAND_SAMPLES = ['#0e4d45', '#1d3a6b', '#0f766e', '#a3202e', '#111111', '#f5c518', '#ffffff', '#7dd3fc', '#e11d48', '#6b21a8', '#84cc16', '#9ca3af', '#c2410c', '#003366'];
const yalin = (() => {
  const f = CATALOG.find((x) => x.id === 'yalin-galeri');
  assert.ok(f, 'Yalın Galeri ailesi yok');
  return compileDesign(f, parseSiteConfig({}));
})();
const inputOf = (design, colors, theme = design.theme) => ({ theme, colors, typography: design.typography, style: design.style });

describe('O-1 · Mülk sahipleri bandı: etiket ana renk zemininde okunur (>= 4,5:1)', () => {
  test('OC-00 işaretleme: bant bg-primary, etiket .eyebrow + text-primary-fg', () => {
    assert.ok(MARKUP.band.has('owner-cta') && MARKUP.band.has('bg-primary'));
    assert.ok(MARKUP.eyebrow.has('eyebrow') && MARKUP.eyebrow.has('text-primary-fg'));
  });

  test('OC-01 Yalın Galeri: 18 palet (açık/koyu izinli), marka renkleri ve özel ana renkler', (t) => {
    assert.equal(yalin.theme, 'yalin');
    const fails = [];
    const ratios = [];
    const check = (label, r) => {
      ratios.push(r.ratio);
      if (r.ratio < AA) fails.push(`${label}: ${r.ratio.toFixed(2)} (${r.fg} / ${r.bg}; ${r.rule})`);
    };
    for (const p of PALETTES) {
      for (const dark of [false, true]) check(`palet ${p.id}${dark ? ' (koyu izinli)' : ''}`, ownerCtaEyebrow(inputOf(yalin, { mode: 'preset', preset: p.id, scheme: p.scheme }), undefined, dark));
    }
    for (const c of BRAND_SAMPLES) {
      check(`marka ${c}`, ownerCtaEyebrow(inputOf(yalin, { mode: 'brand', scheme: 'light' }), { primary_color: c, accent_color: '#b5813a' }));
      check(`özel ${c}`, ownerCtaEyebrow(inputOf(yalin, { mode: 'custom', preset: yalin.colors.preset, scheme: 'light', tokens: { primary: c } })));
    }
    t.diagnostic(`min ${Math.min(...ratios).toFixed(2)} maks ${Math.max(...ratios).toFixed(2)} (${ratios.length} varyasyon)`);
    assert.deepEqual(fails, []);
  });

  test('OC-02 18 tasarım ailesi (kendi paleti ve teması)', () => {
    assert.equal(CATALOG.length, 18);
    const fails = [];
    for (const f of CATALOG) {
      const d = compileDesign(f, parseSiteConfig({}));
      const r = ownerCtaEyebrow(inputOf(d, d.colors), undefined, true);
      if (r.ratio < AA) fails.push(`${f.id}: ${r.ratio.toFixed(2)} (${r.rule})`);
    }
    assert.deepEqual(fails, []);
  });

  test('OC-03 her tema × 18 palet', () => {
    const fails = [];
    for (const theme of Object.keys(THEMES)) {
      for (const p of PALETTES) {
        const r = ownerCtaEyebrow(inputOf(yalin, { mode: 'preset', preset: p.id, scheme: p.scheme }, theme), undefined, true);
        if (r.ratio < AA) fails.push(`${theme}/${p.id}: ${r.ratio.toFixed(2)} (${r.rule})`);
      }
    }
    assert.deepEqual(fails, []);
  });
});
