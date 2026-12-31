import type { z } from 'zod';
import { stableJson } from '@/lib/same-value';
import { formatOpeningHours, parseOpeningHours } from '@/modules/content/hours';
import { applyBrandDraft } from '@/site-config/brand';
import { defaultFooterColumns, defaultNavigation } from '@/site-config/defaults';
import { BRAND_FIELDS, PAGE_KEYS, SECTION_SCHEMAS, SITE_SECTIONS, parseSiteConfig, type BrandField, type HomeSectionConfig, type SiteConfig, type SiteSection, type StyleConfig } from '@/site-config/schema';
import type { OrgSettings } from '@/platform/tenant/tenant';
import {
  BRAND_NAMES,
  HOME_SECTION_NAMES,
  INTERACTION_NAMES,
  LINK_NAMES,
  PAGE_NAMES,
  SCHEMA_TYPE_NAMES,
  TOKEN_NAMES,
  homeSectionsOrDefault,
} from '@/site-editor/revision-diff-labels';
import { SURFACE_PART_LABELS, findDesignFamily } from '@/site-factory/families';
import { FIXED_SLOT_LABELS, VARIANT_LABELS } from '@/site-factory/labels';
import { findSiteType } from '@/site-factory/site-types';
import { findPalette } from '@/theme-engine/palettes';
import { THEMES } from '@/theme-engine/themes';
import { FONT_CATALOG } from '@/theme-engine/typography/catalog';

/**
 * İKİ SİTE SÜRÜMÜNÜN FARKI (saf fonksiyon; yalnız okur). İki yapılandırma belgesini sitenin gösterdiği hâliyle
 * karşılaştırır ve "hangi sayfada, hangi bölümde, ne değişti" listesini düz metin olarak verir.
 *
 *  - Kayıtlı olmayan menü, ana sayfa ve alt bölüm varsayılan içerikle karşılaştırılır (ziyaretçi onu görür).
 *  - Listeler kimlikle eşlenir; sıra değişince yalnız gerçekten yeri değişen öğe "taşındı" sayılır.
 *  - Şemanın tanımadığı alan ya da değer sessizce atlanmaz, teknik adı da gösterilmez: "başka bir ayar değişti" denir.
 *  - Çıktı HTML içermez; ekranda metin olarak basılır.
 */
export type ChangeKind = 'added' | 'removed' | 'moved' | 'changed';

export interface Change {
  kind: ChangeKind;
  what: string;
  before?: string;
  after?: string;
  /** Eski / yeni değer yerine gösterilen kısa açıklama */
  note?: string;
}

export interface DiffSection {
  name: string;
  changes: Change[];
}

export interface DiffPage {
  name: string;
  sections: DiffSection[];
}

export interface SiteDiff {
  pages: DiffPage[];
  total: number;
  /** Eski sürümde marka bilgisi yoksa false: marka ve iletişim karşılaştırılmadı */
  brandCompared: boolean;
}

/** Karşılaştırılacak taraf: ham yapılandırma + (varsa) markanın tamamı */
export interface SiteSnapshot {
  config: Record<string, unknown>;
  brand: Record<string, unknown> | null;
}

type Row = Record<string, unknown>;
type Format = (value: unknown) => string | undefined;
type FieldSpec = readonly [key: string, name: string, format?: Format];

const ALL_PAGES = 'Bütün sayfalar';
const HOME_PAGE = 'Ana sayfa';
const OTHER_SETTING = 'Başka bir ayar';

const isRow = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v);
const isBlank = (v: unknown) => v === undefined || v === null || v === '';
const same = (a: unknown, b: unknown) => stableJson(isBlank(a) ? null : a) === stableJson(isBlank(b) ? null : b);

// --------------------------------------------------------------------------- Tarafların hazırlanması
const pickBrand = (source: Row): Row => Object.fromEntries(BRAND_FIELDS.filter((k) => source[k] !== undefined).map((k) => [k, source[k]]));

/** Kayıtlı sürüm: marka, yayın anındaki tam hâliyle belgenin içindedir (çok eski sürümde olmayabilir) */
export function revisionSnapshot(config: unknown): SiteSnapshot {
  const { brand, ...rest } = isRow(config) ? config : {};
  return { config: rest, brand: isRow(brand) && Object.keys(brand).length > 0 ? brand : null };
}

/** Yayındaki site ya da taslak: marka ofis ayarlarındadır; taslakta bekleyen marka değişiklikleri üstüne biner */
export function currentSnapshot(config: unknown, settings: OrgSettings): SiteSnapshot {
  const { brand, ...rest } = isRow(config) ? config : {};
  return { config: rest, brand: pickBrand(applyBrandDraft(settings, parseSiteConfig({ brand }).brand) as unknown as Row) };
}

// --------------------------------------------------------------------------- Metin
const TEXT_LIMIT = 280;
const CONTEXT = 60;

/** Kesme noktası bir harfi (vekil çift) ikiye bölmesin */
const safeCut = (s: string, i: number) => (i > 0 && i < s.length && /[\uDC00-\uDFFF]/.test(s[i]) && /[\uD800-\uDBFF]/.test(s[i - 1]) ? i - 1 : i);
const cut = (s: string, from: number, to: number) => {
  const a = safeCut(s, from);
  const b = safeCut(s, Math.min(to, s.length));
  return `${a > 0 ? '…' : ''}${s.slice(a, b)}${b < s.length ? '…' : ''}`;
};

/** Değişmeyen uzun parçanın yalnız değişikliğe komşu uçları kalır */
function shorten(s: string, atStart: boolean, atEnd: boolean): string {
  if (s.length <= (atStart || atEnd ? CONTEXT : 2 * CONTEXT)) return s;
  const head = atStart ? '' : s.slice(0, safeCut(s, CONTEXT));
  const tail = atEnd ? '' : s.slice(safeCut(s, s.length - CONTEXT));
  return `${head}…${tail}`;
}

/** Sözcük eşleme tablosunun üst sınırı; aşılırsa (şemanın izin verdiği metinde olmaz) aradaki metin bütün gösterilir */
const MAX_CELLS = 4_500_000;

/**
 * Uzun metinlerde DEĞİŞEN HER YER ve çevresi gösterilir; yalnız aradaki değişmeyen kısım "…" olur. Baştaki ve sondaki
 * ortak kısım ayrıldıktan sonra kalan metin sözcük sözcük eşlenir.
 */
function excerpt(a: string, b: string): [string, string] {
  if (a.length <= TEXT_LIMIT && b.length <= TEXT_LIMIT) return [a, b];
  const min = Math.min(a.length, b.length);
  let head = 0;
  while (head < min && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < min - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const words = (s: string) => s.slice(head, s.length - tail).match(/\S+\s*|\s+/g) ?? [];
  const [x, y] = [words(a), words(b)];
  let [left, right] = ['', ''];
  let equal = a.slice(0, head);
  let atStart = true;
  const flush = (atEnd: boolean) => {
    const part = shorten(equal, atStart, atEnd);
    left += part;
    right += part;
    equal = '';
    atStart = false;
  };
  const change = (from: string, to: string) => {
    if (atStart || equal) flush(false);
    left += from;
    right += to;
  };
  const width = y.length + 1;
  if ((x.length + 1) * width > MAX_CELLS) change(x.join(''), y.join(''));
  else {
    // common[i][j]: x'in i'den, y'nin j'den sonraki kısmındaki en uzun ortak sözcük dizisi
    const common = new Uint16Array((x.length + 1) * width);
    for (let i = x.length - 1; i >= 0; i--) {
      for (let j = y.length - 1; j >= 0; j--) {
        const at = i * width + j;
        common[at] = x[i] === y[j] ? common[at + width + 1] + 1 : Math.max(common[at + width], common[at + 1]);
      }
    }
    let [i, j] = [0, 0];
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) {
        equal += x[i++];
        j++;
      } else if (j >= y.length || (i < x.length && common[(i + 1) * width + j] >= common[i * width + j + 1])) change(x[i++], '');
      else change('', y[j++]);
    }
  }
  equal += a.slice(a.length - tail);
  flush(true);
  return [left, right];
}

const clip = (s: string | undefined) => (s === undefined ? undefined : cut(s, 0, TEXT_LIMIT));
const squeeze = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Eski ve yeni değerden tek değişiklik satırı */
function valueChange(what: string, before: string | undefined, after: string | undefined): Change {
  if (before === undefined && after !== undefined) return { kind: 'added', what, after: clip(after) };
  if (after === undefined && before !== undefined) return { kind: 'removed', what, before: clip(before) };
  if (before === undefined || after === undefined || before === after) return { kind: 'changed', what };
  if (squeeze(before) === squeeze(after)) return { kind: 'changed', what, note: 'Yalnız boşluk ya da satır düzeni değişti.' };
  const [a, b] = excerpt(before, after);
  return { kind: 'changed', what, before: a, after: b };
}

// --------------------------------------------------------------------------- Değer adları
const text: Format = (v) => (typeof v === 'string' && v.trim() ? v : typeof v === 'number' ? String(v) : undefined);
const onOff: Format = (v) => (v === true ? 'Açık' : 'Kapalı');
const visibility: Format = (v) => (v === false ? 'Gizli' : 'Görünüyor');
/** Kapalı listeden değer: adı bilinmeyen değer için teknik kimlik yerine genel ifade */
const oneOf =
  (names: Record<string, string>, empty: string): Format =>
  (v) =>
    isBlank(v) ? empty : (Object.hasOwn(names, String(v)) ? names[String(v)] : 'Başka bir seçenek');

const link: Format = (v) => {
  if (typeof v !== 'string' || !v.trim()) return undefined;
  const path = v.replace(/\/+$/, '') || '/';
  if (Object.hasOwn(LINK_NAMES, path)) return LINK_NAMES[path];
  if (v.startsWith('tel:')) return `Telefon: ${v.slice(4)}`;
  if (v.startsWith('mailto:')) return `E-posta: ${v.slice(7)}`;
  return v;
};

const font: Format = (v) => (isBlank(v) ? 'Temanın yazı tipi' : (FONT_CATALOG[v as keyof typeof FONT_CATALOG]?.name ?? 'Başka bir seçenek'));
const quoted = (s: string) => `“${s}”`;

// --------------------------------------------------------------------------- Toplayıcı
class Collector {
  private readonly pages = new Map<string, Map<string, Change[]>>();
  total = 0;

  add(page: string, section: string, change: Change) {
    const sections = this.pages.get(page) ?? new Map<string, Change[]>();
    this.pages.set(page, sections);
    const list = sections.get(section) ?? [];
    sections.set(section, list);
    // Aynı satır iki alandan gelebilir (enlem + boylam = tek "ofis konumu")
    if (change.before === undefined && change.after === undefined && list.some((c) => c.what === change.what && c.kind === change.kind && c.before === undefined && c.after === undefined)) return;
    list.push(change);
    this.total++;
  }

  fields(page: string, section: string, specs: readonly FieldSpec[], a: Row, b: Row, prefix = '') {
    for (const [key, name, format = text] of specs) {
      if (!same(a[key], b[key])) this.add(page, section, valueChange(`${prefix}${name}`, format(a[key]), format(b[key])));
    }
  }

  result(order: readonly string[]): DiffPage[] {
    return order.flatMap((name) => {
      const sections = this.pages.get(name);
      return sections ? [{ name, sections: [...sections].map(([section, changes]) => ({ name: section, changes })) }] : [];
    });
  }
}

// --------------------------------------------------------------------------- Listeler
interface Pair<T> {
  item: T;
  /** 1'den başlayan sıra */
  at: number;
}

/** Artan en uzun alt dizinin (yerinde kalan öğeler) indisleri */
function keptInOrder(seq: number[]): Set<number> {
  const best = seq.map(() => 1);
  const prev = seq.map(() => -1);
  let last = -1;
  for (let i = 0; i < seq.length; i++) {
    for (let j = 0; j < i; j++) {
      if (seq[j] < seq[i] && best[j] + 1 > best[i]) {
        best[i] = best[j] + 1;
        prev[i] = j;
      }
    }
    if (last < 0 || best[i] > best[last]) last = i;
  }
  const kept = new Set<number>();
  for (let i = last; i >= 0; i = prev[i]) kept.add(i);
  return kept;
}

/** Kimliği (yoksa `alike` anahtarı) aynı olan öğeleri eşler; aynı kimlik iki kez geçerse sırayla eşlenir */
function matchList<T extends { id: string }>(a: T[], b: T[], alike: (x: T) => string | null) {
  const partner = new Map<number, number>();
  const used = new Set<number>();
  for (const key of [(x: T) => x.id, alike]) {
    const waiting = new Map<string, number[]>();
    a.forEach((x, i) => {
      const k = used.has(i) ? null : key(x);
      if (k !== null) waiting.set(k, [...(waiting.get(k) ?? []), i]);
    });
    b.forEach((x, j) => {
      const k = partner.has(j) ? null : key(x);
      const i = k === null ? undefined : waiting.get(k)?.shift();
      if (i === undefined) return;
      partner.set(j, i);
      used.add(i);
    });
  }
  const common = b.flatMap((item, j) => (partner.has(j) ? [{ before: { item: a[partner.get(j)!], at: partner.get(j)! + 1 } as Pair<T>, after: { item, at: j + 1 } as Pair<T> }] : []));
  const kept = keptInOrder(common.map((c) => c.before.at));
  return {
    removed: a.filter((_, i) => !used.has(i)),
    added: b.filter((_, j) => !partner.has(j)),
    common: common.map((c, i) => ({ ...c, moved: !kept.has(i) })),
  };
}

const moved = (what: string, from: number, to: number): Change =>
  from === to ? { kind: 'moved', what, note: 'Diğer öğelere göre sırası değişti.' } : { kind: 'moved', what, before: `${from}. sıra`, after: `${to}. sıra` };

// --------------------------------------------------------------------------- Ana sayfa
const HOME_FIELDS: readonly FieldSpec[] = [
  ['enabled', 'Görünürlük', visibility],
  ['eyebrow', 'Üst etiket'],
  ['title', 'Başlık'],
  ['description', 'Açıklama'],
  ['body', 'Metin'],
  ['ctaLabel', 'Düğme yazısı'],
  ['ctaHref', 'Düğme bağlantısı', link],
];

const NAME_WORDS = 5;
const NAME_LIMIT = 40;

/** Metin bölümü başlığıyla, başlığı yoksa metninin ilk sözcükleriyle anılır */
function homeName(s: HomeSectionConfig) {
  const name = HOME_SECTION_NAMES[s.type];
  if (s.type !== 'text') return name;
  if (s.title) return `${name}: ${s.title}`;
  const content = squeeze(s.body ?? s.description ?? s.eyebrow ?? '');
  if (!content) return name;
  const start = content.split(' ').slice(0, NAME_WORDS).join(' ');
  const short = start.slice(0, safeCut(start, NAME_LIMIT));
  return `${name}: ${quoted(`${short}${short.length < content.length ? '…' : ''}`)}`;
}

/** Listelenen her bölümün adı; aynı ad birden çok bölümdeyse sırası eklenir */
function homeNames(b: HomeSectionConfig[], removed: HomeSectionConfig[], a: HomeSectionConfig[]) {
  const count = new Map<string, number>();
  for (const s of [...b, ...removed]) count.set(homeName(s), (count.get(homeName(s)) ?? 0) + 1);
  const named = (s: HomeSectionConfig, place: string) => ((count.get(homeName(s)) ?? 0) > 1 ? `${homeName(s)} (${place})` : homeName(s));
  return new Map([...b.map((s, i) => [s, named(s, `${i + 1}. sırada`)] as const), ...removed.map((s) => [s, named(s, `eski sürümde ${a.indexOf(s) + 1}. sırada`)] as const)]);
}

function diffHome(out: Collector, a: HomeSectionConfig[], b: HomeSectionConfig[]) {
  const content = (s: HomeSectionConfig) => clip([s.title, s.description, s.body].filter(Boolean).join('\n') || undefined);
  const list = matchList(a, b, (s) => (s.type === 'text' ? null : s.type));
  const names = homeNames(b, list.removed, a);
  const name = (s: HomeSectionConfig) => names.get(s) ?? homeName(s);
  // Yeni sürümdeki sırayla; silinenler sonda
  for (const s of b) {
    if (list.added.includes(s)) out.add(HOME_PAGE, name(s), { kind: 'added', what: 'Bölüm', after: content(s), ...(s.enabled ? {} : { note: 'Bölüm gizli olarak eklendi.' }) });
    const c = list.common.find((x) => x.after.item === s);
    if (!c) continue;
    if (c.moved) out.add(HOME_PAGE, name(s), moved('Bölüm', c.before.at, c.after.at));
    // Bölümün türü değiştiyse (aynı kimlik, başka içerik) bunu da söyle
    if (c.before.item.type !== s.type) out.add(HOME_PAGE, name(s), valueChange('Bölüm türü', HOME_SECTION_NAMES[c.before.item.type], HOME_SECTION_NAMES[s.type]));
    out.fields(HOME_PAGE, name(s), HOME_FIELDS, c.before.item, s);
  }
  for (const s of list.removed) out.add(HOME_PAGE, name(s), { kind: 'removed', what: 'Bölüm', before: content(s) });
}

// --------------------------------------------------------------------------- Menü ve alt bölüm
type LinkItem = { id: string; label: string; href: string; visible: boolean };
const LINK_FIELDS: readonly FieldSpec[] = [
  ['label', 'yazı'],
  ['href', 'bağlantı', link],
  ['visible', 'görünürlük', visibility],
];

function diffLinks<T extends LinkItem>(out: Collector, section: string, a: T[], b: T[], naming: (label: string) => string, onCommon?: (before: T, after: T) => void) {
  const childNames = (x: T) => ('children' in x && Array.isArray(x.children) ? (x.children as LinkItem[]).map((c) => c.label) : []);
  const target = (x: T) => clip([link(x.href), childNames(x).length ? `Alt öğeler: ${childNames(x).join(', ')}` : ''].filter(Boolean).join('\n'));
  const list = matchList(a, b, (x) => `${x.label}\n${x.href}`);
  for (const x of list.removed) out.add(ALL_PAGES, section, { kind: 'removed', what: naming(x.label), before: target(x) });
  for (const x of list.added) out.add(ALL_PAGES, section, { kind: 'added', what: naming(x.label), after: target(x), ...(x.visible ? {} : { note: 'Gizli olarak eklendi.' }) });
  for (const c of list.common) {
    const what = naming(c.after.item.label);
    if (c.moved) out.add(ALL_PAGES, section, moved(what, c.before.at, c.after.at));
    out.fields(ALL_PAGES, section, LINK_FIELDS, c.before.item, c.after.item, `${what}, `);
    onCommon?.(c.before.item, c.after.item);
  }
}

const MENU = 'Menü';
const FOOTER = 'Alt bölüm';

function diffNavigation(out: Collector, a: SiteConfig['navigation'], b: SiteConfig['navigation']) {
  const shown = (n: SiteConfig['navigation']) => (n && n.length > 0 ? n : defaultNavigation());
  diffLinks(out, MENU, shown(a), shown(b), (label) => `${quoted(label)} menü öğesi`, (x, y) =>
    diffLinks(out, MENU, x.children, y.children, (label) => `${quoted(y.label)} altındaki ${quoted(label)}`),
  );
}

function diffFooter(out: Collector, a: SiteConfig['footer'], b: SiteConfig['footer']) {
  out.fields(
    ALL_PAGES,
    FOOTER,
    [
      ['about', 'Kısa açıklama'],
      ['copyright', 'Telif yazısı'],
      ['showContact', 'İletişim bilgileri', visibility],
      ['showHours', 'Çalışma saatleri', visibility],
      ['showSocial', 'Sosyal medya', visibility],
    ],
    a,
    b,
  );
  const list = matchList(a.columns ?? defaultFooterColumns(), b.columns ?? defaultFooterColumns(), (c) => c.title);
  const column = (title: string) => `${quoted(title)} sütunu`;
  const links = (c: { links: LinkItem[] }) => clip(c.links.map((l) => l.label).join(', ') || undefined);
  for (const c of list.removed) out.add(ALL_PAGES, FOOTER, { kind: 'removed', what: column(c.title), before: links(c) });
  for (const c of list.added) out.add(ALL_PAGES, FOOTER, { kind: 'added', what: column(c.title), after: links(c) });
  for (const { before, after, moved: isMoved } of list.common) {
    if (isMoved) out.add(ALL_PAGES, FOOTER, moved(column(after.item.title), before.at, after.at));
    out.fields(ALL_PAGES, FOOTER, [['title', 'başlık']], { title: before.item.title }, { title: after.item.title }, `${column(after.item.title)}, `);
    diffLinks(out, FOOTER, before.item.links, after.item.links, (label) => `${quoted(after.item.title)} sütunundaki ${quoted(label)}`);
  }
}

// --------------------------------------------------------------------------- Üst bölüm, tasarım, SEO, sayfalar
function diffHeader(out: Collector, a: SiteConfig['header'], b: SiteConfig['header']) {
  const section = 'Üst bölüm';
  const flat = (h: SiteConfig['header']): Row => ({ ...h, ctaLabel: h.cta?.label, ctaHref: h.cta?.href, mobilePhone: h.mobile.showPhone, mobileWhatsapp: h.mobile.showWhatsapp });
  out.fields(
    ALL_PAGES,
    section,
    [
      ['brand', 'Logo ve ad gösterimi', oneOf({ auto: 'Otomatik (logo varsa logo, yoksa ad)', logo: 'Yalnızca logo', 'logo-name': 'Logo + şirket adı', name: 'Yalnızca şirket adı' }, 'Otomatik')],
      ['showTagline', 'Adın altında slogan', visibility],
      ['style', 'Görünüm', oneOf({ light: 'Açık zemin', dark: 'Koyu zemin' }, 'Temadan')],
      ['height', 'Yükseklik', oneOf({ regular: 'Normal', compact: 'Kompakt' }, 'Normal')],
      ['sticky', 'Kaydırınca yerinde kalma', onOff],
      ['showPhone', 'Telefon düğmesi', visibility],
      ['showWhatsapp', 'WhatsApp düğmesi', visibility],
      ['showFavorites', 'Favoriler simgesi', visibility],
      ['ctaLabel', 'Çağrı düğmesinin yazısı'],
      ['ctaHref', 'Çağrı düğmesinin bağlantısı', link],
      ['mobilePhone', 'Telefonda başlıktaki arama simgesi', visibility],
      ['mobileWhatsapp', 'Telefonda menüdeki WhatsApp düğmesi', visibility],
    ],
    flat(a),
    flat(b),
  );
}

const FROM_THEME = 'Temanın seçimi';
const STYLE_FIELDS: readonly FieldSpec[] = [
  ['hero', 'Ana sayfa karşılama alanı düzeni', oneOf(VARIANT_LABELS.hero, FROM_THEME)],
  ['headerLayout', 'Üst bölüm düzeni', oneOf(VARIANT_LABELS.header, FROM_THEME)],
  ['card', 'İlan kartı yüzeyi', oneOf(VARIANT_LABELS.card, FROM_THEME)],
  ['cardLayout', 'İlan kartı düzeni', oneOf(VARIANT_LABELS.cardLayout, FROM_THEME)],
  ['button', 'Düğmeler', oneOf({ rounded: 'Yuvarlatılmış', pill: 'Hap (tam yuvarlak)', square: 'Keskin köşeli' }, FROM_THEME)],
  ['footer', 'Alt bölüm zemini', oneOf({ dark: 'Koyu', light: 'Açık', brand: 'Marka rengi' }, FROM_THEME)],
  ['footerLayout', 'Alt bölüm düzeni', oneOf(VARIANT_LABELS.footer, FROM_THEME)],
  ['motion', 'Hareket dili', oneOf(VARIANT_LABELS.motion, FROM_THEME)],
];
const SLOT_FIELDS: readonly FieldSpec[] = FIXED_SLOT_LABELS.map(([key, name]) => [key, name, oneOf({ standard: 'Standart', none: 'Yok', ...SURFACE_PART_LABELS[key] }, 'Standart')]);

function diffDesign(out: Collector, a: SiteConfig, b: SiteConfig) {
  const section = 'Tasarım';
  const add = (specs: readonly FieldSpec[], x: Row, y: Row) => out.fields(ALL_PAGES, section, specs, x, y);
  const origin = (s: StyleConfig): Row => ({ ...s.origin });
  add([['family', 'Tasarım ailesi', (v) => (isBlank(v) ? 'Seçilmedi' : (findDesignFamily(String(v))?.name ?? 'Başka bir seçenek'))]], origin(a.style), origin(b.style));
  add([['theme', 'Tema', (v) => THEMES[v as SiteConfig['theme']]?.name ?? 'Başka bir seçenek']], { theme: a.theme }, { theme: b.theme });
  add(STYLE_FIELDS, a.style, b.style);
  // Standart ile boş aynı görünümdür
  const slots = (s: StyleConfig): Row => Object.fromEntries(Object.entries(s.slots ?? {}).filter(([, v]) => v !== 'standard' && v !== 'none'));
  const [sa, sb] = [slots(a.style), slots(b.style)];
  add([...SLOT_FIELDS, ['interactions', 'Hareketli ayrıntılar', (v) => (Array.isArray(v) && v.length ? v.map((x) => INTERACTION_NAMES[x as keyof typeof INTERACTION_NAMES] ?? 'Başka bir seçenek').join(', ') : undefined)]], sa, sb);
  add(
    [
      ['siteType', 'Site türü', (v) => (isBlank(v) ? undefined : (findSiteType(String(v))?.name ?? 'Başka bir seçenek'))],
      ['homepage', 'Ana sayfa düzeni', oneOf(VARIANT_LABELS.homepage, 'Ailenin düzeni')],
    ],
    origin(a.style),
    origin(b.style),
  );
}

function diffLook(out: Collector, a: SiteConfig, b: SiteConfig) {
  out.fields(
    ALL_PAGES,
    'Renkler',
    [
      ['mode', 'Renk kaynağı', oneOf({ brand: 'Ofisin marka renkleri', preset: 'Hazır palet', custom: 'Özel' }, 'Ofisin marka renkleri')],
      ['preset', 'Hazır palet', (v) => (isBlank(v) ? 'Seçilmedi' : (findPalette(String(v))?.name ?? 'Başka bir seçenek'))],
      ['scheme', 'Görünüm', oneOf({ light: 'Açık', dark: 'Koyu' }, 'Açık')],
    ],
    a.colors,
    b.colors,
  );
  out.fields(ALL_PAGES, 'Renkler', Object.entries(TOKEN_NAMES).map(([key, name]): FieldSpec => [key, name, (v) => text(v) ?? 'Paletteki renk']), { ...a.colors.tokens }, { ...b.colors.tokens });
  out.fields(
    ALL_PAGES,
    'Yazı tipi',
    [
      ['heading', 'Başlık yazı tipi', font],
      ['body', 'Metin yazı tipi', font],
      ['headingWeight', 'Başlık kalınlığı', oneOf({ 400: 'Normal', 500: 'Orta', 600: 'Yarı kalın', 700: 'Kalın' }, FROM_THEME)],
      ['scale', 'Yazı boyutu', (v) => `%${Math.round((typeof v === 'number' ? v : 1) * 100)}`],
    ],
    { ...a.typography, scale: a.typography.scale ?? 1 },
    { ...b.typography, scale: b.typography.scale ?? 1 },
  );
}

const SEARCH_VIEW = 'Google ve paylaşım görünümü';

function diffPages(out: Collector, a: SiteConfig['pages'], b: SiteConfig['pages']) {
  for (const key of PAGE_KEYS) {
    const [x, y]: Row[] = [{ visible: true, ...a[key] }, { visible: true, ...b[key] }];
    out.fields(PAGE_NAMES[key], 'Sayfa ayarları', [['visible', 'Görünürlük', visibility], ['title', 'Sayfa başlığı']], x, y);
    out.fields(PAGE_NAMES[key], SEARCH_VIEW, [['seoTitle', 'Arama sonucu başlığı'], ['seoDescription', 'Arama sonucu açıklaması'], ['ogTitle', 'Paylaşım başlığı'], ['ogDescription', 'Paylaşım açıklaması']], x, y);
  }
}

function diffSeo(out: Collector, a: SiteConfig['seo'], b: SiteConfig['seo']) {
  out.fields(
    ALL_PAGES,
    SEARCH_VIEW,
    [
      ['title', 'Site başlığı'],
      ['description', 'Site açıklaması'],
      ['robots', 'Arama motorlarına', oneOf({ index: 'Açık', noindex: 'Kapalı' }, 'Açık')],
      ['schemaType', 'İşletme türü', oneOf(SCHEMA_TYPE_NAMES, 'Emlak ofisi')],
      ['priceRange', 'Fiyat aralığı'],
    ],
    a,
    b,
  );
}

// --------------------------------------------------------------------------- Marka
const BRAND_PLACES = {
  hero: [HOME_PAGE, HOME_SECTION_NAMES.hero],
  identity: [ALL_PAGES, 'Firma kimliği'],
  contact: [ALL_PAGES, 'İletişim bilgileri'],
  colors: [ALL_PAGES, 'Renkler'],
  images: [ALL_PAGES, 'Logo ve görseller'],
  seo: [ALL_PAGES, SEARCH_VIEW],
} as const;

/** Karşılama alanında bölümün kendi metni ofis ayarından önce gelir (components/patterns/hero/content.ts) */
function heroNotes(home: SiteConfig['home']): Partial<Record<BrandField, string>> {
  const hero = homeSectionsOrDefault(home).find((s) => s.type === 'hero');
  return {
    ...(hero?.title ? { hero_title: 'Karşılama alanında bu değil, bölümün kendi başlığı gösterilir.' } : {}),
    ...(hero?.description ? { hero_subtitle: 'Karşılama alanında bu değil, bölümün kendi açıklaması gösterilir.' } : {}),
  };
}

function diffBrand(out: Collector, a: Row, b: Row, notes: Partial<Record<BrandField, string>>) {
  for (const key of BRAND_FIELDS) {
    // Alan o sürümde hiç saklanmamışsa (sonradan eklenen alan) "silindi" denmez; geri yükleme de ona dokunmaz
    if (!Object.hasOwn(a, key) || !Object.hasOwn(b, key)) continue;
    const { place, name, format } = BRAND_NAMES[key];
    const [x, y] = key === 'opening_hours' ? [a[key], b[key]].map((v) => (Array.isArray(v) && v.length === 0 ? null : v)) : [a[key], b[key]];
    if (same(x, y)) continue;
    const [page, section] = BRAND_PLACES[place];
    if (format === 'hidden') out.add(page, section, { kind: isBlank(x) ? 'added' : isBlank(y) ? 'removed' : 'changed', what: name });
    else if (format === 'hours') {
      const hours: Format = (v) => formatOpeningHours(parseOpeningHours(v)).join('\n') || undefined;
      out.add(page, section, valueChange(name, hours(x), hours(y)));
    } else {
      const change = valueChange(name, text(x), text(y));
      const note = [change.note, notes[key]].filter(Boolean).join(' ');
      out.add(page, section, note ? { ...change, note } : change);
    }
  }
}

// --------------------------------------------------------------------------- Şemanın tanımadığı alanlar
const SECTION_PLACES: Record<SiteSection, readonly [page: string, section: string]> = {
  theme: [ALL_PAGES, 'Tasarım'],
  style: [ALL_PAGES, 'Tasarım'],
  colors: [ALL_PAGES, 'Renkler'],
  typography: [ALL_PAGES, 'Yazı tipi'],
  header: [ALL_PAGES, 'Üst bölüm'],
  navigation: [ALL_PAGES, MENU],
  footer: [ALL_PAGES, FOOTER],
  seo: [ALL_PAGES, SEARCH_VIEW],
  home: [HOME_PAGE, 'Bölümler'],
  pages: [ALL_PAGES, 'Sayfa ayarları'],
};
const OTHER_PLACE = [ALL_PAGES, 'Diğer ayarlar'] as const;

/** Ham değerde olup doğrulanmış değerde olmayan (şemanın tanımadığı) kısım */
function unknownPart(raw: unknown, parsed: unknown): unknown {
  if (Array.isArray(raw)) {
    if (!Array.isArray(parsed)) return raw;
    const out: Row = {};
    raw.forEach((item, i) => {
      const extra = isRow(item) ? unknownPart(item, parsed[i]) : undefined;
      if (extra !== undefined) out[isRow(item) && typeof item.id === 'string' ? item.id : String(i)] = extra;
    });
    return Object.keys(out).length ? out : undefined;
  }
  if (!isRow(raw)) return undefined;
  if (!isRow(parsed)) return raw;
  const out: Row = {};
  for (const [key, value] of Object.entries(raw)) {
    if (isBlank(value)) continue;
    const extra = Object.hasOwn(parsed, key) ? unknownPart(value, parsed[key]) : value;
    if (extra !== undefined) out[key] = extra;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Bölümü iki tarafta da doğrular. Biri bile okunamıyorsa (ör. bu sürümün tanımadığı bir seçenek) alan alan karşılaştırma
 * yanıltıcı olur: içerik farklıysa yalnız "başka bir ayar değişti" denir ve bölüm iki tarafta da varsayılana eşitlenir.
 */
function readSections(out: Collector, a: Row, b: Row): [Row, Row] {
  const [left, right]: [Row, Row] = [{}, {}];
  const parse = (schema: z.ZodType, raw: unknown) => (isBlank(raw) ? { ok: true, value: undefined } : ((r) => ({ ok: r.success, value: r.data as unknown }))(schema.safeParse(raw)));
  const other = ([page, section]: readonly [string, string]) => out.add(page, section, { kind: 'changed', what: OTHER_SETTING });
  for (const key of SITE_SECTIONS) {
    const [x, y] = [parse(SECTION_SCHEMAS[key], a[key]), parse(SECTION_SCHEMAS[key], b[key])];
    if (!x.ok || !y.ok) {
      if (!same(a[key], b[key])) other(SECTION_PLACES[key]);
      continue;
    }
    if (!same(unknownPart(a[key], x.value), unknownPart(b[key], y.value))) other(SECTION_PLACES[key]);
    left[key] = x.value;
    right[key] = y.value;
  }
  const rest = (doc: Row) => Object.fromEntries(Object.entries(doc).filter(([k, v]) => !(SITE_SECTIONS as string[]).includes(k) && !isBlank(v)));
  if (!same(rest(a), rest(b))) other(OTHER_PLACE);
  return [left, right];
}

// --------------------------------------------------------------------------- Giriş noktası
const PAGE_ORDER = [HOME_PAGE, ...PAGE_KEYS.map((k) => PAGE_NAMES[k]), ALL_PAGES];

/** `before` sürümünden `after` sürümüne geçince değişenler */
export function diffSiteVersions(before: SiteSnapshot, after: SiteSnapshot): SiteDiff {
  const out = new Collector();
  const brandCompared = before.brand !== null && after.brand !== null;
  // Marka önce: karşılama başlığı, iletişim ve logo en çok aranan değişikliklerdir
  if (before.brand && after.brand) {
    diffBrand(out, before.brand, after.brand, heroNotes(parseSiteConfig(after.config).home));
    const unknown = (brand: Row) => Object.fromEntries(Object.entries(brand).filter(([k, v]) => !(BRAND_FIELDS as readonly string[]).includes(k) && !isBlank(v)));
    if (!same(unknown(before.brand), unknown(after.brand))) out.add(...OTHER_PLACE, { kind: 'changed', what: OTHER_SETTING });
  }
  const [rawA, rawB] = readSections(out, before.config, after.config);
  const [a, b] = [parseSiteConfig(rawA), parseSiteConfig(rawB)];
  diffHome(out, homeSectionsOrDefault(a.home), homeSectionsOrDefault(b.home));
  diffPages(out, a.pages, b.pages);
  diffHeader(out, a.header, b.header);
  diffNavigation(out, a.navigation, b.navigation);
  diffFooter(out, a.footer, b.footer);
  diffDesign(out, a, b);
  diffLook(out, a, b);
  diffSeo(out, a.seo, b.seo);
  return { pages: out.result(PAGE_ORDER), total: out.total, brandCompared };
}
