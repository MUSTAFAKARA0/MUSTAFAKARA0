/**
 * KARAYS tasarım belirteçleri (APEX + SIGNATURE, 2027) — TEK KAYNAK.
 *
 * Renk, yazı ölçeği, köşe, gölge ve hareket değerleri yalnız bu dosyada yazılır; CSS çıktısı
 * `src/styles/karays-tokens.css` bu dosyadan üretilir (tests/unit/design-tokens.test.mjs dosyayı bayt bayt karşılaştırır;
 * bilinçli değişiklikte yalnız yerelde `TOKENS_UPDATE=1 npm run test:unit` ile yenilenir).
 *
 * İki katman (better-colors › token-naming):
 *   1. Ham değerler (`--ks-raw-*`): renk adı + basamak. Bileşenler ASLA doğrudan kullanmaz.
 *   2. Anlamsal değerler (`--ks-bg`, `--ks-text`, `--ks-accent` …): bileşenlerin kullandığı adlar.
 *
 * Kapsam: belirteçler `:root`a yazılmaz. Yalnız KARAYS yüzeylerinin köklerinde tanımlanır (TOKEN_SCOPES); ofis ziyaretçi
 * siteleri (tema motoru, `src/theme-engine`) bu dosyadan etkilenmez.
 *
 * Marka katmanı yüzeye göre ayrılır:
 *   - karays.com ve platform konsolu: KARAYS mavisi (#004CFA) ve lacivert menü.
 *   - emlakçı paneli ve ofis girişi (white-label): vurgu, menü ve grafik renkleri O OFİSİN renginden türeyen `--pn-*`
 *     değişkenlerine bağlanır (src/platform/branding/panel-theme.ts). Panelde sabit KARAYS mavisi/laciverti YOKTUR.
 */
import { MOTION } from '@/lib/motion/tokens';
import { contrastRatio, parse, toHex } from '@/platform/branding/theme';

type RGB = [number, number, number];

const WHITE = '#ffffff';
const BLACK = '#000000';

function blend(a: string, b: string, weightA: number): string {
  const A = parse(a);
  const B = parse(b);
  return toHex([0, 1, 2].map((i) => A[i] * weightA + B[i] * (1 - weightA)) as RGB);
}

/** Rengi verilen bütün zeminlerde en az `min` kontrasta gelene kadar siyaha yaklaştırır (ton korunur). */
export function readableOn(color: string, backgrounds: readonly string[], min = 4.5): string {
  let c = color;
  for (let i = 0; i < 80 && Math.min(...backgrounds.map((b) => contrastRatio(c, b))) < min; i++) c = blend(c, BLACK, 0.95);
  return c;
}

/* ------------------------------------------------------------------ 1. Ham palet */

export const RAW = {
  /** KARAYS marka mavisi ve türevleri */
  blue600: '#004cfa',
  blue700: '#003cc7',
  blue300: '#75a7ff',
  blue50: '#eaf0ff',
  /** Lacivert (karays.com sahneleri, konsol yan menüsü) */
  navy900: '#14213d',
  navy800: '#1b2c4b',
  navy700: '#263a5e',
  /** Nötrler: #111827 … #F5F7FB */
  ink900: '#111827',
  ink700: '#3f4b5f',
  ink500: '#64748b',
  ink300: '#9aa6b8',
  line300: '#c5cedb',
  line200: '#dce2eb',
  sunk100: '#e9edf4',
  canvas50: '#f5f7fb',
  canvas25: '#fafbfd',
  white: WHITE,
  /** Durum (dolgu tonları; metin tonları aşağıda AA'ya göre türetilir) */
  green500: '#159b72',
  amber500: '#d99427',
  red500: '#d94b55',
  sky500: '#2786d8',
  /** Grafik paleti (sıra anlam taşır: 1 ana seri, 2 karşılaştırma, 3-6 kategoriler) */
  chart1: '#004cfa',
  chart2: '#75a7ff',
  chart3: '#16b8a6',
  chart4: '#8b78f6',
  chart5: '#e9a23b',
  chart6: '#18b889',
} as const;

/** Metnin okunacağı açık zeminler (yüzey, tuval, çökük) */
const LIGHT_SURFACES = [RAW.white, RAW.canvas25, RAW.canvas50, RAW.sunk100] as const;

/** Dolgu üzerindeki yazı: beyaz, olmazsa koyu nötr, o da olmazsa siyah (her durumda ≥ 4,5:1) */
function onColor(fill: string): string {
  if (contrastRatio(WHITE, fill) >= 4.5) return WHITE;
  return contrastRatio(RAW.ink900, fill) >= 4.5 ? RAW.ink900 : BLACK;
}

/**
 * Durum tonu: solid (nokta, çubuk, simge: brifteki değer), strong (beyaz yazılı dolgu: düğme, sayaç rozeti),
 * soft + border (yumuşak zemin ve kenarı), text (açık zeminlerde ve soft üzerinde ≥ 4,5:1), on (solid üzerindeki yazı).
 */
function status(solid: string) {
  const soft = blend(solid, WHITE, 0.12);
  return { solid, strong: readableOn(solid, [WHITE], 4.5), soft, border: blend(solid, WHITE, 0.38), text: readableOn(solid, [...LIGHT_SURFACES, soft], 4.5), on: onColor(solid) };
}

/* ------------------------------------------------------------------ 2. Anlamsal değerler */

export const COLOR = {
  bg: RAW.canvas50,
  bgSurface: RAW.white,
  bgRaised: RAW.white,
  bgSubtle: RAW.canvas25,
  bgSunken: RAW.sunk100,
  text: RAW.ink900,
  textSecondary: RAW.ink700,
  /** İkincil/yardımcı metin: bütün açık zeminlerde ≥ 4,5:1 (ham #64748B çökük zeminde yetmez, koyulaştırılır) */
  textMuted: readableOn(RAW.ink500, LIGHT_SURFACES, 4.5),
  textDisabled: RAW.ink300,
  textInverse: RAW.white,
  border: RAW.line200,
  /** Denetim kenarı (girdi, onay kutusu): metin dışı öğe, ≥ 3:1 */
  borderStrong: readableOn(RAW.line300, [RAW.white, RAW.canvas50], 3),
  separator: RAW.sunk100,
  overlay: 'rgb(17 24 39 / 0.56)',
  success: status(RAW.green500),
  warning: status(RAW.amber500),
  danger: status(RAW.red500),
  info: status(RAW.sky500),
} as const;

/** KARAYS'in kendi yüzeyleri (karays.com, platform konsolu, platform girişi) için marka katmanı */
export const BRAND = {
  accent: RAW.blue600,
  accentHover: RAW.blue700,
  accentSoft: RAW.blue50,
  accentBorder: blend(RAW.blue600, WHITE, 0.3),
  accentText: readableOn(RAW.blue600, [...LIGHT_SURFACES, RAW.blue50], 4.5),
  onAccent: RAW.white,
  focus: RAW.blue600,
  navBg: RAW.navy900,
  navBg2: RAW.navy800,
  navLine: RAW.navy700,
  navText: '#eef2f9',
  navTextMuted: readableOn('#aab6cb', [RAW.navy900, RAW.navy800], 4.5),
  navActive: RAW.blue600,
  onNavActive: RAW.white,
  chart: [RAW.chart1, RAW.chart2, RAW.chart3, RAW.chart4, RAW.chart5, RAW.chart6],
} as const;

/**
 * Emlakçı paneli ve ofis girişi için marka katmanı: değer değil, `--pn-*` bağlantısı (ofis renginden türeyen değişkenler).
 * `fallback` nötr bir --ks-* adıdır (KARAYS mavisi değildir): ofis teması olmayan panel sayfasında vurgu nötre düşer.
 */
export const PANEL_BRAND_LINKS: Record<string, { pn: string; fallback: string }> = {
  accent: { pn: 'brand', fallback: 'text' },
  'accent-hover': { pn: 'brand-hover', fallback: 'text' },
  'accent-soft': { pn: 'brand-soft', fallback: 'bg-sunken' },
  'accent-border': { pn: 'line-ui', fallback: 'border-strong' },
  'accent-text': { pn: 'brand-text', fallback: 'text' },
  'on-accent': { pn: 'on-brand', fallback: 'text-inverse' },
  focus: { pn: 'focus', fallback: 'text' },
  'nav-bg': { pn: 'side-bg', fallback: 'bg-sunken' },
  'nav-bg-2': { pn: 'side-bg-2', fallback: 'bg-sunken' },
  'nav-line': { pn: 'side-line', fallback: 'border' },
  'nav-text': { pn: 'side-ink', fallback: 'text' },
  'nav-text-muted': { pn: 'side-ink-3', fallback: 'text-secondary' },
  'nav-active': { pn: 'side-hi', fallback: 'text' },
  'on-nav-active': { pn: 'side-hi-fg', fallback: 'text-inverse' },
  'chart-1': { pn: 'c1', fallback: 'text' },
  'chart-2': { pn: 'c2', fallback: 'text-secondary' },
  'chart-3': { pn: 'c3', fallback: 'text-muted' },
  'chart-4': { pn: 'c4', fallback: 'text-secondary' },
  'chart-5': { pn: 'c5', fallback: 'text-muted' },
  'chart-6': { pn: 'c6', fallback: 'text' },
};

/**
 * Panelde nötrler ve durum renkleri de ofis kapsamındaki değişkenlere bağlanır: panelin açık/koyu teması `--pn-*` ve
 * panel.css'in koyu durum renkleri üzerinden çalışır; --ks-* kullanan bir ilkel bileşen iki temada da doğru boyanır.
 */
export const PANEL_SURFACE_LINKS: Record<string, string> = {
  bg: 'var(--pn-bg-2)',
  'bg-surface': 'var(--pn-surf)',
  'bg-raised': 'var(--pn-surf)',
  'bg-subtle': 'var(--pn-surf-2)',
  'bg-sunken': 'var(--pn-bg-3)',
  text: 'var(--pn-ink)',
  'text-secondary': 'var(--pn-ink-2)',
  'text-muted': 'var(--pn-ink-3)',
  border: 'var(--pn-line)',
  'border-strong': 'var(--pn-line-ui)',
  separator: 'var(--pn-line-2)',
  'success-text': 'var(--success)',
  'success-soft': 'var(--success-soft)',
  'warning-text': 'var(--warning)',
  'warning-soft': 'var(--warning-soft)',
  'danger-text': 'var(--danger)',
  'danger-soft': 'var(--danger-soft)',
  'info-text': 'var(--info)',
  'info-soft': 'var(--info-soft)',
};

/* ------------------------------------------------------------------ 3. Yazı */

export const FONT = {
  /** Başlık: Manrope; gövde: Inter (next/font/local, src/platform/branding/system-fonts.ts). Yedek: sistem yazı tipi. */
  display: "var(--font-apex-manrope, ui-sans-serif), ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  body: "var(--font-apex-inter, ui-sans-serif), ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  mono: "var(--font-geistmono, ui-monospace), ui-monospace, 'SFMono-Regular', Menlo, monospace",
} as const;

export interface TypeStep {
  /** Tasarım ölçüsü (px): 64 / 36 / 28 / 18 / 16 / 14 / 13 / 12 */
  px: number;
  /** Dar ekranda en küçük ölçü (px); verilmezse sabit */
  minPx?: number;
  lineHeight: number;
  tracking: string;
  weight: number;
  family: 'display' | 'body';
}

/** Ölçek 64/36/28/18/16/14/13/12. Başlıklar akışkandır (390 px'te taşmaz); gövde adımları sabittir. */
export const TYPE: Record<string, TypeStep> = {
  display: { px: 64, minPx: 38, lineHeight: 1.04, tracking: '-0.032em', weight: 700, family: 'display' },
  h1: { px: 36, minPx: 28, lineHeight: 1.12, tracking: '-0.022em', weight: 700, family: 'display' },
  h2: { px: 28, minPx: 23, lineHeight: 1.18, tracking: '-0.016em', weight: 700, family: 'display' },
  h3: { px: 18, lineHeight: 1.35, tracking: '-0.008em', weight: 650, family: 'display' },
  lead: { px: 16, lineHeight: 1.6, tracking: '0', weight: 400, family: 'body' },
  body: { px: 14, lineHeight: 1.55, tracking: '0', weight: 400, family: 'body' },
  small: { px: 13, lineHeight: 1.5, tracking: '0', weight: 400, family: 'body' },
  caption: { px: 12, lineHeight: 1.4, tracking: '0.01em', weight: 500, family: 'body' },
};

/** Akışkan ölçü: 390 px'te minPx, 1440 px'te px (arada doğrusal); rem tabanlı (kullanıcı yazı boyutuna uyar). */
export function fontSize(step: TypeStep): string {
  const rem = (px: number) => `${+(px / 16).toFixed(4)}rem`;
  if (!step.minPx || step.minPx === step.px) return rem(step.px);
  const slope = (step.px - step.minPx) / (1440 - 390);
  const base = step.minPx - slope * 390;
  return `clamp(${rem(step.minPx)}, ${rem(+base.toFixed(3))} + ${+(slope * 100).toFixed(4)}vw, ${rem(step.px)})`;
}

/* ------------------------------------------------------------------ 4. Şekil ve yükselti */

/** Köşe 6 / 10 / 14 / 18 / 24 */
export const RADIUS = { xs: 6, sm: 10, md: 14, lg: 18, xl: 24 } as const;

/** Üç yükselti: kart (dinlenme), kalkış (hover/açılır), açılır (menü/modal). Lacivert tabanlı, nötr yüzeylerde. */
export const SHADOW = {
  card: '0 1px 2px rgb(20 33 61 / 0.05), 0 1px 1px rgb(20 33 61 / 0.03)',
  lift: '0 2px 4px rgb(20 33 61 / 0.05), 0 12px 28px -12px rgb(20 33 61 / 0.18)',
  pop: '0 4px 8px rgb(20 33 61 / 0.06), 0 28px 60px -20px rgb(20 33 61 / 0.28)',
} as const;

/* ------------------------------------------------------------------ 5. Hareket */

/** Süreler, eğriler, sıralı giriş adımları: src/lib/motion/tokens.ts (istemci paketine yalnız o küçük dosya girer) */
export { MOTION } from '@/lib/motion/tokens';

/* ------------------------------------------------------------------ 6. CSS çıktısı */

/** Belirteçlerin tanımlandığı kökler (hepsi KARAYS yüzeyi; ofis ziyaretçi sitesi yok) */
export const TOKEN_SCOPES = {
  /** Ortak katman + nötrler: üç yüzeyin kökü */
  all: ["html[data-surface='panel']", "html[data-surface='platform']", '.karay-site'],
  /** KARAYS marka katmanı */
  karays: ["html[data-surface='platform']", '.karay-site'],
  /**
   * Ofis marka katmanı: `--pn-*` değişkenlerinin TANIMLANDIĞI öğeler (var() tanımlandığı öğede çözülür; bu yüzden kök yerine
   * ofis kapsamının kendisi). Panel kabuğu: [data-org-theme]; ofis girişi: [data-auth-surface='office'].
   */
  office: [
    "html[data-surface='panel'] [data-org-theme]",
    "html[data-surface='panel'] body:has([data-org-theme])",
    "html[data-surface='panel'] [data-auth-surface='office']",
  ],
} as const;

/** Marka ham renkleri (mavi, lacivert, grafik): yalnız KARAYS marka katmanında yazılır; panel kapsamına hiç girmez */
const BRAND_RAW = /^(blue|navy|chart)/;

const kebab = (s: string) => s.replace(/[A-Z0-9]+/g, (m) => `-${m.toLowerCase()}`);

function sharedDeclarations(): [string, string][] {
  const d: [string, string][] = [];
  for (const [k, v] of Object.entries(RAW)) if (!BRAND_RAW.test(k)) d.push([`raw-${kebab(k)}`, v]);
  for (const [k, v] of Object.entries(COLOR)) {
    if (typeof v === 'string') d.push([kebab(k), v]);
    else {
      d.push([k, v.solid], [`${k}-strong`, v.strong], [`${k}-soft`, v.soft], [`${k}-border`, v.border], [`${k}-text`, v.text], [`on-${k}`, v.on]);
    }
  }
  d.push(['font-display', FONT.display], ['font-body', FONT.body], ['font-mono', FONT.mono]);
  for (const [k, s] of Object.entries(TYPE)) {
    d.push([`fs-${k}`, fontSize(s)], [`lh-${k}`, String(s.lineHeight)], [`ls-${k}`, s.tracking], [`fw-${k}`, String(s.weight)]);
  }
  for (const [k, v] of Object.entries(RADIUS)) d.push([`r-${k}`, `${v}px`]);
  d.push(['r-pill', '999px']);
  for (const [k, v] of Object.entries(SHADOW)) d.push([`shadow-${k}`, v]);
  for (const [k, v] of Object.entries(MOTION.duration)) d.push([`dur-${k}`, `${v}ms`]);
  for (const [k, v] of Object.entries(MOTION.ease)) d.push([`ease-${kebab(k)}`, v]);
  return d;
}

function karaysBrandDeclarations(): [string, string][] {
  const d: [string, string][] = [];
  for (const [k, v] of Object.entries(RAW)) if (BRAND_RAW.test(k)) d.push([`raw-${kebab(k)}`, v]);
  for (const [k, v] of Object.entries(BRAND)) {
    if (Array.isArray(v)) v.forEach((c, i) => d.push([`chart-${i + 1}`, c]));
    else d.push([kebab(k), v as string]);
  }
  return d;
}

const block = (selectors: readonly string[], decls: [string, string][]) => `${selectors.join(',\n')} {\n${decls.map(([n, v]) => `  --ks-${n}: ${v};`).join('\n')}\n}\n`;

/** `src/styles/karays-tokens.css` içeriği (üretilen dosya; elle düzenlenmez) */
export function designTokensCss(): string {
  const head = `/*
 * OTOMATİK ÜRETİLİR — elle düzenlemeyin. Kaynak: src/platform/branding/design-tokens.ts
 * Yenileme (yalnız yerelde): TOKENS_UPDATE=1 npm run test:unit
 *
 * KARAYS tasarım belirteçleri (--ks-*). Yalnız KARAYS yüzeylerinin köklerinde tanımlıdır; :root ve ofis ziyaretçi siteleri
 * etkilenmez. Emlakçı panelinde marka katmanı ofisin kendi renginden (--pn-*) gelir.
 */
`;
  // Panelde ofis teması olmayan sayfalar (kurulum, erişim yok): marka katmanı nötre düşer, KARAYS mavisi kullanılmaz
  const panelNeutral = Object.entries(PANEL_BRAND_LINKS).map(([k, v]) => [k, `var(--ks-${v.fallback})`] as [string, string]);
  const panelBrand = Object.entries(PANEL_BRAND_LINKS).map(([k, v]) => [k, `var(--pn-${v.pn})`] as [string, string]);
  return [
    head,
    '/* 1. Ortak katman: ham palet, nötrler, durum, yazı, köşe, gölge, hareket */',
    block(TOKEN_SCOPES.all, sharedDeclarations()),
    '/* 2. KARAYS marka katmanı: karays.com, platform konsolu ve platform girişi */',
    block(TOKEN_SCOPES.karays, karaysBrandDeclarations()),
    '/* 3. Emlakçı paneli, ofis teması olmayan sayfa: marka katmanı nötr (KARAYS mavisi yok) */',
    block(["html[data-surface='panel']"], panelNeutral),
    '/* 4. Ofis katmanı: emlakçı paneli ve ofis girişi. Nötrler, durum ve marka o ofisin --pn-* değişkenlerinden (açık + koyu tema) */',
    block(TOKEN_SCOPES.office, [...(Object.entries(PANEL_SURFACE_LINKS) as [string, string][]), ...panelBrand]),
  ].join('\n');
}
