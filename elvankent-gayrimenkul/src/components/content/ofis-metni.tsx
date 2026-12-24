import type { ReactNode } from 'react';
import { useLocale, useT } from '#i18n';
import { ICERIK } from '@/i18n/tr/site/icerik';

/** Ofisin yazdığı kısa metin: Türkçe olmayan sayfada `lang="tr"` ile işaretlenir (ekran okuyucu doğru okur). Türkçede sarılmaz. */
export function OfisMetni({ children }: { children: ReactNode }) {
  return useLocale() === 'tr' ? children : <span lang="tr">{children}</span>;
}

/** Ofisin yazdığı uzun metin (sayfa, yazı, bölge anlatımı): Türkçe olmayan sayfada üstünde kısa not çıkar */
export function OfisGovdesi({ children }: { children: ReactNode }) {
  const t = useT(ICERIK);
  if (t.locale === 'tr') return children;
  return (
    <>
      <p className="mb-6 text-sm text-muted-foreground">{t('metinTurkce')}</p>
      <div lang="tr">{children}</div>
    </>
  );
}
