import 'server-only';
import { getT } from '#i18n';
import { TASARIM_AYRINTI } from '@/i18n/tr/taksonomi/tasarim-ayrinti';
import { tasarimMetni } from '@/site-factory/tasarim-dili';
import type { TemaMetinleri } from '@/components/site-editor/appearance-forms';
import type { FamilyMeta } from '@/site-factory/catalog-segments';
import { PALETTES } from '@/theme-engine/palettes';
import { THEME_LIST } from '@/theme-engine/themes';

/**
 * Tasarım kataloğunun metinleri, çizilen sayfanın dilinde (ofis paneli ve ilk kurulum). Çeviri SUNUCUDA yapılır: tarayıcıya
 * yalnız izinli ailelerin metni gider. Türkçede her zaman kaynaktaki metin gösterilir (site-factory, theme-engine).
 */
export { tasarimMetni };

export function ayrintiMetni(anahtar: string, kaynak: string): string {
  const t = getT(TASARIM_AYRINTI);
  return t.locale !== 'tr' && Object.hasOwn(TASARIM_AYRINTI.tr, anahtar) ? (t as unknown as (k: string) => string)(anahtar) : kaynak;
}

/** Aile kartının parçaları (site-factory/families.ts › familyParts) */
export const parcaMetni = (anahtar: string, kaynak: string, n?: number): string => (n === undefined ? ayrintiMetni(anahtar, tasarimMetni(anahtar, kaynak)) : getT(TASARIM_AYRINTI)('bolumSayisi', { n }));

export const aileAyrintisi = (id: string, m: FamilyMeta): FamilyMeta => ({
  ...m,
  tags: m.tags.map((x, i) => ayrintiMetni(`etiket.${id}.${i}`, x)),
  bestFor: m.bestFor.map((x, i) => ayrintiMetni(`uygun.${id}.${i}`, x)), // i18n-disi: anahtar
  ...(m.notFor ? { notFor: ayrintiMetni(`uygunDegil.${id}`, m.notFor) } : {}),
  mood: m.mood.map((x, i) => ayrintiMetni(`ton.${id}.${i}`, x)),
});

/** Tema galerisinin metinleri; Türkçede `undefined` (sayfaya veri eklenmez, form kaynaktaki metni gösterir) */
export function temaMetinleri(): TemaMetinleri | undefined {
  if (getT(TASARIM_AYRINTI).locale === 'tr') return undefined;
  return Object.fromEntries(THEME_LIST.map((x) => [x.id, { name: tasarimMetni(`tema.${x.id}`, x.name), description: ayrintiMetni(`tema.${x.id}.aciklama`, x.description), audience: ayrintiMetni(`tema.${x.id}.kime`, x.audience) }])) as TemaMetinleri;
}

/** Hazır paletlerin adları; Türkçede `undefined` (form kaynaktaki adı gösterir) */
export const paletMetinleri = (): Partial<Record<string, string>> | undefined =>
  getT(TASARIM_AYRINTI).locale === 'tr' ? undefined : Object.fromEntries(PALETTES.map((p) => [p.id, tasarimMetni(`palet.${p.id}`, p.name)]));
