import { getT } from '#i18n';
import type { T } from '@/i18n/cekirdek';
import { TASARIM } from '@/i18n/tr/taksonomi/tasarim';
import { PALETTES } from '@/theme-engine/palettes';

/** Tasarım kataloğunun adı, sayfanın dilinde. Türkçe her zaman kaynaktaki addır; karşılığı olmayan ad da kaynaktan gösterilir. */
export function tasarimMetni(anahtar: string, kaynak: string, t: T<typeof TASARIM.tr> = getT(TASARIM)): string {
  return t.locale !== 'tr' && Object.hasOwn(TASARIM.tr, anahtar) ? t(anahtar as keyof typeof TASARIM.tr) : kaynak;
}

/** Palet kimliği → ad (ilk kurulum). Türkçede `undefined`: sayfaya veri eklenmez, ekran kaynaktaki adı gösterir */
export const paletAdlari = (t: T<typeof TASARIM.tr> = getT(TASARIM)): Record<string, string> | undefined =>
  t.locale === 'tr' ? undefined : Object.fromEntries(PALETTES.map((p) => [p.id, tasarimMetni(`palet.${p.id}`, p.name, t)]));
