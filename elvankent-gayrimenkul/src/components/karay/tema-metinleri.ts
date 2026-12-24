import { getT } from '#i18n';
import type { TemaMetinleri } from '@/components/karay/theme-showcase';
import { TASARIM } from '@/i18n/tr/taksonomi/tasarim';
import { TASARIM_AYRINTI } from '@/i18n/tr/taksonomi/tasarim-ayrinti';
import { THEME_LIST } from '@/theme-engine/themes';

/** Tema vitrininin adları ve açıklamaları sayfanın dilinde (sunucuda kurulur); Türkçede vitrin tema motorunun kendi metnini kullanır */
export function temaMetinleri(): TemaMetinleri {
  const ad = getT(TASARIM);
  const ayrinti = getT(TASARIM_AYRINTI);
  return Object.fromEntries(THEME_LIST.map(({ id }) => [id, { name: ad(`tema.${id}`), audience: ayrinti(`tema.${id}.kime`), description: ayrinti(`tema.${id}.aciklama`) }]));
}
