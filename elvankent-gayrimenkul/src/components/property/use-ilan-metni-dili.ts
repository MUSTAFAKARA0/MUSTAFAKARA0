import { useLocale } from '#i18n';

/**
 * Ofisin yazdığı ilan başlığı ve açıklaması henüz yalnız Türkçedir: Türkçe olmayan sayfada `lang="tr"` ile işaretlenir
 * (ekran okuyucu doğru okur, tarayıcı çevirebilir). Türkçe sayfada nitelik yazılmaz.
 */
export const useIlanMetniDili = (): 'tr' | undefined => (useLocale() === 'tr' ? undefined : 'tr');
