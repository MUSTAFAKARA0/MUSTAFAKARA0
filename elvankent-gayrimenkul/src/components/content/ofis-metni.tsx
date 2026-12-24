import type { ReactNode } from 'react';
import { useLocale, useT } from '#i18n';
import { ICERIK } from '@/i18n/tr/site/icerik';

/** Ofisin yazdığı kısa metin: İngilizcesi girilmemişse (`ceviri` yok) Türkçe olmayan sayfada `lang="tr"` ile işaretlenir. Türkçede sarılmaz. */
export function OfisMetni({ children, ceviri }: { children: ReactNode; ceviri?: 'en' }) {
  return useLocale() === 'tr' || ceviri ? children : <span lang="tr">{children}</span>;
}

/** Ofisin yazdığı uzun metin (sayfa, yazı, bölge anlatımı): İngilizcesi girilmemişse üstünde kısa not çıkar */
export function OfisGovdesi({ children, ceviri }: { children: ReactNode; ceviri?: 'en' }) {
  const t = useT(ICERIK);
  if (t.locale === 'tr' || ceviri) return children;
  return (
    <>
      <p className="mb-6 text-sm text-muted-foreground">{t('metinTurkce')}</p>
      <div lang="tr">{children}</div>
    </>
  );
}
