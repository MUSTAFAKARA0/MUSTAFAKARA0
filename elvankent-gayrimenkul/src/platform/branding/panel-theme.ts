/**
 * Ofis paneli teması (KARAYS 2.0, PR-3): panelde ağırlık ofisin marka rengidir (sahip kararı 29.11.2026).
 * Ofis renginden (organization_settings.primary_color / accent_color) panel tokenları türetilir.
 *
 * Kurallar:
 * - Yalnız EKLEME: `theme.ts` (buildTheme/themeCss) değişmez; ofis siteleri ve site simgesi etkilenmez.
 * - Hiçbir renk ofise göre elle yazılmaz; her metin/zemin çifti döngüyle ≥ 4,5:1, metin dışı öğeler (odak halkası,
 *   çizgi, grafik) ≥ 3:1'e getirilir — her giriş renginde (beyaz, siyah, gri, parlak sarı dahil; birim test: panel-theme).
 * - Parlak ofis renginde (göreli parlaklık > 0,3) açık temada yan menü krem tonludur, aktif öğe doygun ofis rengidir;
 *   koyu temada açma işlemi HSL açıklığıyla yapılır (ton ve doygunluk korunur).
 * - Grafik serileri (`--pn-c1..c6`) de ofisin ana ve vurgu renginden türer; panelde sabit KARAYS mavisi/laciverti yoktur
 *   (birim test: panel-theme "sabit palet yok").
 * - Çıktı yalnız `#rrggbb` → CSS'e yazılırken enjeksiyon yolu yok. Prototip: design-lab/karays-2/concept-d-ofis (aynı matematik).
 */
import { contrastRatio as ratio, parse, safeColor, toHex } from '@/platform/branding/theme';

type RGB = [number, number, number];
export type PanelMode = 'light' | 'dark';

const W = '#ffffff';
const K = '#000000';
const DK = '#141a18';

export const PANEL_DEFAULT_PRIMARY = '#0e4d45';
export const PANEL_DEFAULT_ACCENT = '#b5813a';

function lum(hex: string): number {
  const c = parse(hex).map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

function mix(a: string, b: string, w: number): string {
  const A = parse(a);
  const B = parse(b);
  return toHex([0, 1, 2].map((i) => A[i] * w + B[i] * (1 - w)) as RGB);
}

const fgFor = (h: string) => (ratio(h, W) >= 4.5 ? W : DK);

function hsl(h: string): [number, number, number] {
  const c = parse(h).map((v) => v / 255);
  const mx = Math.max(...c);
  const mn = Math.min(...c);
  const l = (mx + mn) / 2;
  const d = mx - mn;
  let s = 0;
  let H = 0;
  if (d) {
    s = d / (1 - Math.abs(2 * l - 1));
    H = mx === c[0] ? ((c[1] - c[2]) / d + 6) % 6 : mx === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4;
  }
  return [H * 60, s, l];
}

function unhsl(H: number, s: number, l: number): string {
  const k = (n: number) => {
    const a = s * Math.min(l, 1 - l);
    const q = (n + H / 30) % 12;
    return 255 * (l - a * Math.max(-1, Math.min(q - 3, 9 - q, 1)));
  };
  return toHex([k(0), k(8), k(4)]);
}

const worst = (c: string, bgs: string[]) => Math.min(...bgs.map((b) => ratio(c, b)));
const lift = (c: string) => {
  const [H, s, l] = hsl(c);
  return unhsl(H, s, Math.min(1, l + 0.012));
};

/** Açık zeminde siyaha doğru, koyu zeminde HSL açıklığıyla; birden çok zeminin en kötüsüne karşı. */
function ensure(c: string, bgs: string | string[], min: number): string {
  const list = ([] as string[]).concat(bgs);
  const dark = list.reduce((s, b) => s + lum(b), 0) / list.length <= 0.4;
  for (let i = 0; i < 90 && worst(c, list) < min; i++) c = dark ? lift(c) : mix(c, K, 0.94);
  return c;
}

/** Dolgu rengi: üstündeki yazı (beyaz ya da koyu) ≥ 4,5:1 olacak şekilde en az kaydırma. */
function fill(c: string, up: boolean | 0): string {
  if (Math.max(ratio(c, W), ratio(c, DK)) >= 4.5) return c;
  let d = c;
  let l = c;
  let nd = 0;
  let nl = 0;
  while (ratio(d, W) < 4.5 && nd < 90) {
    d = mix(d, K, 0.96);
    nd++;
  }
  while (ratio(l, DK) < 4.5 && nl < 90) {
    l = lift(l);
    nl++;
  }
  return up === 0 ? d : up || nl <= nd ? l : d;
}

/** Rengi hedef göreli parlaklığa (siyah ya da beyazla karıştırarak) getirir. */
function toLum(c: string, t: number): string {
  const k = lum(c) > t;
  const o = k ? K : W;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const m = (lo + hi) / 2;
    if ((lum(mix(c, o, m)) > t) === k) hi = m;
    else lo = m;
  }
  return mix(c, o, (lo + hi) / 2);
}

export interface PanelThemeTokens {
  mode: PanelMode;
  bg: string; bg2: string; bg3: string; surf: string; surf2: string;
  ink: string; ink2: string; ink3: string;
  line: string; line2: string; lineUi: string;
  brand: string; brandHover: string; brandInk: string; brandText: string; brandSoft: string; onBrand: string; draw: string;
  live: string; liveSoft: string; liveDot: string;
  sun: string; sunSoft: string; sunInk: string; focus: string;
  sideBg: string; sideBg2: string; sideInk: string; sideInk2: string; sideInk3: string; sideAct: string; sideHover: string;
  sideLine: string; sideHi: string; sideHiFg: string; sideFocus: string; sideSun: string;
  /**
   * Grafik paleti (APEX, 2027): altı seri rengi de O OFİSİN ana ve vurgu renginden türer (sabit palet yok).
   * c1 ana seri (= draw), c2 karşılaştırma serisi (aynı ton, belirgin biçimde açık/koyu), c3 vurgu rengi (= sun),
   * c4-c6 ana ve vurgu tonunun komşu tonları. Hepsi grafik zeminlerinde (surf, bg2, bg3) ≥ 3:1 (WCAG 1.4.11).
   */
  c1: string; c2: string; c3: string; c4: string; c5: string; c6: string;
  /** Yan menü zemini açık mı (parlak ofis rengi, açık tema) */
  sideLight: boolean;
}

/**
 * Grafik serileri. Ton kaydırma HSL'de yapılır; renksiz (gri/siyah/beyaz) ofiste kaydırılacak ton olmadığından vurgu
 * renginin tonu, o da renksizse açıklık basamakları kullanılır. Her renk zeminlerin en kötüsüne karşı ≥ 3:1'e getirilir.
 */
function chartSeries(P: string, A: string, draw: string, sun: string, bgs: string[], dark: boolean): [string, string, string, string, string, string] {
  const [ph, ps] = hsl(P);
  const [ah, as] = hsl(A);
  const chromaP = ps >= 0.12;
  const chromaA = as >= 0.12;
  const fit = (c: string) => ensure(c, bgs, 3);
  const L = dark ? 0.66 : 0.46;
  const tone = (h: number, s: number, l: number) => fit(unhsl(((h % 360) + 360) % 360, Math.min(0.82, Math.max(0.42, s)), l));
  const [, , dl] = hsl(draw);
  // c2: aynı tonun ikinci basamağı. Önce zeminden uzak olmayan yön denenir (açık temada daha açık); 3:1 tutmuyorsa
  // (parlak ofis rengi) öbür yöne gidilir: ana seriyle arasında her durumda belirgin açıklık farkı kalır.
  const step = (l: number) => (chromaP ? unhsl(ph, Math.min(0.82, Math.max(0.42, ps * 0.9)), l) : unhsl(0, 0, l));
  const near = fit(step(dark ? Math.max(0.3, dl - 0.2) : Math.min(0.7, dl + 0.2)));
  const c2 = Math.abs(hsl(near)[2] - dl) >= 0.1 ? near : fit(step(dark ? Math.min(0.92, dl + 0.16) : Math.max(0.14, dl - 0.16)));
  const baseH = chromaP ? ph : chromaA ? ah : 0;
  const baseS = chromaP ? ps : chromaA ? as : 0;
  if (!chromaP && !chromaA) {
    return [draw, c2, sun, fit(unhsl(0, 0, dark ? 0.78 : 0.3)), fit(unhsl(0, 0, dark ? 0.58 : 0.44)), fit(unhsl(0, 0, dark ? 0.88 : 0.18))];
  }
  const accH = chromaA ? ah : baseH + 150;
  const accS = chromaA ? as : baseS;
  return [draw, c2, sun, tone(baseH + 38, baseS, L), tone(accH + 34, accS, L + 0.04), tone(baseH - 42, baseS, L - 0.04)];
}

export function buildPanelTheme(primaryColor: string | null | undefined, accentColor: string | null | undefined, mode: PanelMode = 'light'): PanelThemeTokens {
  const P = safeColor(primaryColor, PANEL_DEFAULT_PRIMARY);
  const A = safeColor(accentColor, PANEL_DEFAULT_ACCENT);
  const dark = mode === 'dark';
  const brightP = lum(P) > 0.3;
  // Parlak renklerde koyu yüzeyler çamurlaşmasın: doygunluk düşürülür
  const Pd = brightP ? mix(P, '#808080', 0.3) : P;

  let bg: string, bg2: string, bg3: string, surf: string, surf2: string, brandSoft: string, line2: string, line: string;
  if (!dark) {
    bg = W; surf = W; bg2 = mix(P, W, 0.035); surf2 = mix(P, W, 0.02); bg3 = mix(P, W, 0.08);
    brandSoft = mix(P, W, 0.1); line2 = mix(P, W, 0.14); line = mix(P, W, 0.22);
  } else {
    bg = toLum(Pd, 0.007); bg2 = toLum(Pd, 0.012); surf = toLum(Pd, 0.019); surf2 = toLum(Pd, 0.026);
    bg3 = toLum(Pd, 0.036); brandSoft = toLum(Pd, 0.045); line2 = toLum(Pd, 0.05); line = toLum(Pd, 0.085);
  }
  const ti = [bg, bg2, bg3, surf, surf2, brandSoft];
  const tx = [surf, bg2, bg3];

  const ink = ensure(dark ? mix(P, W, 0.07) : mix(P, '#0b0f0e', 0.14), ti, 14);
  const ink2 = ensure(mix(ink, dark ? bg : W, dark ? 0.8 : 0.72), ti, 7);
  const ink3 = ensure(mix(ink, dark ? bg : W, dark ? 0.62 : 0.55), ti, 4.5);
  const brandText = ensure(P, ti, 4.5);
  const brandInk = ensure(P, ti, 7);
  const draw = dark ? brandText : ensure(P, tx, 3);
  const focus = ensure(P, ti, dark ? 4.5 : 3);
  const brand = fill(dark ? brandText : P, dark);
  const onBrand = fgFor(brand);
  const brandHover = onBrand === W ? mix(brand, K, 0.86) : mix(brand, W, 0.88);
  const sunSoft = dark ? mix(A, bg2, 0.16) : mix(A, W, 0.14);
  const sunInk = ensure(A, [sunSoft, ...tx], 4.5);
  const sun = ensure(A, tx, dark ? 4.5 : 3);
  const lineUi = ensure(mix(P, W, 0.5), tx, 3);

  // Yan menü: koyu ofis/koyu tema → ofis renginin derin tonu; parlak ofis (açık tema) → krem tonlu, doygun aktif öğe
  const sideLight = brightP && !dark;
  let sb: string, sb2: string, act: string, hov: string, si: string;
  if (sideLight) {
    sb = mix(P, W, 0.12); sb2 = mix(P, W, 0.22); hov = mix(P, W, 0.3); act = brand;
    si = ensure(mix(P, '#0b0f0e', 0.14), [sb, sb2, hov, act], 12);
  } else {
    si = mix(P, W, 0.07);
    sb = dark ? toLum(Pd, 0.004) : mix(P, K, 0.55);
    for (let i = 0; i < 60 && ratio(si, sb) < 9; i++) sb = mix(sb, K, 0.94);
    sb2 = mix(sb, K, 0.78); act = mix(sb, W, 0.84); hov = mix(sb, W, 0.92);
  }
  const [c1, c2, c3, c4, c5, c6] = chartSeries(P, A, draw, sun, tx, dark);
  const sg = [sb, sb2, hov];
  const sideHi = fill(ensure(P, sg, sideLight ? 3 : 4.5), sideLight ? 0 : true);

  return {
    mode, bg, bg2, bg3, surf, surf2, ink, ink2, ink3, line, line2, lineUi,
    brand, brandHover, brandInk, brandText, brandSoft, onBrand, draw,
    live: brandText, liveSoft: brandSoft, liveDot: mix(draw, dark ? K : W, 0.5),
    sun, sunSoft, sunInk, focus,
    sideBg: sb, sideBg2: sb2, sideInk: si,
    sideInk2: ensure(mix(si, sb, 0.78), sg, 7), sideInk3: ensure(mix(si, sb, 0.62), sg, 4.5),
    sideAct: act, sideHover: hov, sideLine: mix(sb, sideLight ? P : W, 0.8),
    sideHi, sideHiFg: fgFor(sideHi), sideFocus: ensure(P, [...sg, act], 3), sideSun: ensure(A, sg, 3),
    c1, c2, c3, c4, c5, c6,
    sideLight,
  };
}

const CSS_NAMES: [string, keyof PanelThemeTokens][] = [
  ['bg', 'bg'], ['bg-2', 'bg2'], ['bg-3', 'bg3'], ['surf', 'surf'], ['surf-2', 'surf2'],
  ['ink', 'ink'], ['ink-2', 'ink2'], ['ink-3', 'ink3'], ['line', 'line'], ['line-2', 'line2'], ['line-ui', 'lineUi'],
  ['brand', 'brand'], ['brand-hover', 'brandHover'], ['brand-ink', 'brandInk'], ['brand-text', 'brandText'], ['brand-soft', 'brandSoft'],
  ['on-brand', 'onBrand'], ['draw', 'draw'], ['live', 'live'], ['live-soft', 'liveSoft'], ['live-dot', 'liveDot'],
  ['sun', 'sun'], ['sun-soft', 'sunSoft'], ['sun-ink', 'sunInk'], ['focus', 'focus'],
  ['side-bg', 'sideBg'], ['side-bg-2', 'sideBg2'], ['side-ink', 'sideInk'], ['side-ink-2', 'sideInk2'], ['side-ink-3', 'sideInk3'],
  ['side-act', 'sideAct'], ['side-hover', 'sideHover'], ['side-line', 'sideLine'], ['side-hi', 'sideHi'], ['side-hi-fg', 'sideHiFg'],
  ['side-focus', 'sideFocus'], ['side-sun', 'sideSun'],
  ['c1', 'c1'], ['c2', 'c2'], ['c3', 'c3'], ['c4', 'c4'], ['c5', 'c5'], ['c6', 'c6'],
];

/** Üretilen `--pn-*` adları (tasarım belirteçleri testi, bağlantıların gerçekten var olduğunu doğrular) */
export const CSS_NAMES_FOR_TEST: readonly string[] = CSS_NAMES.map(([name]) => name);

const HEX = /^#[0-9a-f]{6}$/;

/** `--pn-*` değişkenleri; yalnız doğrulanmış `#rrggbb` değerleri yazılır (enjeksiyon yok). */
export function panelThemeDeclarations(t: PanelThemeTokens): string {
  return CSS_NAMES.map(([name, key]) => {
    const v = t[key];
    if (typeof v !== 'string' || !HEX.test(v)) throw new Error(`panel-theme: geçersiz renk ${String(key)}`);
    return `--pn-${name}:${v}`;
  }).join(';');
}

/**
 * Açık + koyu blok. Koyu değerler org kapsamının kendisine yazılır (org kapsamı globals koyu bloğunu ezdiği için).
 * `scope` yalnız sunucudan gelen sabit seçicidir (ör. `[data-org-theme="<uuid>"]`), kullanıcı girdisi değildir.
 */
export function panelThemeCss(primary: string | null | undefined, accent: string | null | undefined, scope: string): string {
  const light = buildPanelTheme(primary, accent, 'light');
  const dark = buildPanelTheme(primary, accent, 'dark');
  const darkScope = scope
    .split(',')
    .map((s) => `html[data-theme='dark'] ${s.trim()}`)
    .join(',');
  return `${scope}{${panelThemeDeclarations(light)};--pn-side-scheme:${light.sideLight ? 'light' : 'dark'}}${darkScope}{${panelThemeDeclarations(dark)};--pn-side-scheme:dark}`;
}

/**
 * Giriş ekranı türetilmiş belirteçleri (UI-09, yalnız EKLEME): `buildPanelTheme` açık teması + üç ek belirteç.
 * - pl: sağ paftanın plan çizgisi/harfleri (ofis renginin %60 doygunluğu), pafta zeminlerine (sideBg, sideBg2) ≥ 3:1
 * - mark / onMark: paftadaki büyük monogram dolgusu ve üzerindeki yazı (parlak ofis renginde parlak dolgu, yazı ≥ 4,5:1)
 * Hiçbir değer ofise göre elle yazılmaz; her renkte aynı matematik.
 */
export interface AuthThemeTokens extends PanelThemeTokens {
  pl: string;
  mark: string;
  onMark: string;
}

export function buildAuthTheme(primaryColor: string | null | undefined, accentColor: string | null | undefined): AuthThemeTokens {
  const P = safeColor(primaryColor, PANEL_DEFAULT_PRIMARY);
  const t = buildPanelTheme(primaryColor, accentColor, 'light');
  const [h, s, l] = hsl(P);
  const pl = ensure(unhsl(h, s * 0.6, l), [t.sideBg, t.sideBg2], 3);
  const mark = lum(P) > 0.3 ? t.brand : t.sideHi;
  return { ...t, pl, mark, onMark: fgFor(mark) };
}

/**
 * Giriş ekranı CSS'i: yalnız `--pn-*` (açık tema) + `--pn-pl|mark|on-mark`. `scope` sunucudaki sabit seçicidir
 * (`[data-auth-surface="office"]`); değerler doğrulanmış `#rrggbb` olduğundan enjeksiyon yolu yoktur.
 */
export function authThemeCss(primary: string | null | undefined, accent: string | null | undefined, scope: string): string {
  const t = buildAuthTheme(primary, accent);
  for (const [k, v] of [['pl', t.pl], ['mark', t.mark], ['on-mark', t.onMark]]) {
    if (!HEX.test(v)) throw new Error(`panel-theme: geçersiz renk ${k}`);
  }
  return `${scope}{${panelThemeDeclarations(t)};--pn-pl:${t.pl};--pn-mark:${t.mark};--pn-on-mark:${t.onMark}}`;
}
