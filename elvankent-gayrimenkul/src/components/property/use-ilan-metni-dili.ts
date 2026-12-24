import { useLocale } from '#i18n';

/**
 * Ofisin yazdığı ilan başlığı ve açıklamasının dili: İngilizcesi girilmemişse Türkçe olmayan sayfada `lang="tr"` ile işaretlenir
 * (ekran okuyucu doğru okur, tarayıcı çevirebilir). Türkçe sayfada ve çevrilmiş ilanda nitelik yazılmaz.
 */
export function useIlanMetniDili(): (p: { ceviri?: 'en' }) => 'tr' | undefined {
  const locale = useLocale();
  return (p) => (locale === 'tr' || p.ceviri ? undefined : 'tr');
}
