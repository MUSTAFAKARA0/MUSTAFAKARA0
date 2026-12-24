import { getT } from '#i18n';
import type { T } from '@/i18n/cekirdek';
import { TASARIM } from '@/i18n/tr/taksonomi/tasarim';

/** Tasarım kataloğunun adı, sayfanın dilinde. Türkçe her zaman kaynaktaki addır; karşılığı olmayan ad da kaynaktan gösterilir. */
export function tasarimMetni(anahtar: string, kaynak: string, t: T<typeof TASARIM.tr> = getT(TASARIM)): string {
  return t.locale !== 'tr' && Object.hasOwn(TASARIM.tr, anahtar) ? t(anahtar as keyof typeof TASARIM.tr) : kaynak;
}
