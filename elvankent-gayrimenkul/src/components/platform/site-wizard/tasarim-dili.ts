import { getT } from '#i18n';
import { TASARIM } from '@/i18n/tr/taksonomi/tasarim';

/** Tasarım kataloğunun adı, sayfanın dilinde. Türkçe her zaman kaynaktaki addır; karşılığı olmayan ad da kaynaktan gösterilir. */
export function tasarimMetni(anahtar: string, kaynak: string): string {
  const t = getT(TASARIM);
  return t.locale !== 'tr' && Object.hasOwn(TASARIM.tr, anahtar) ? t(anahtar as keyof typeof TASARIM.tr) : kaynak;
}
