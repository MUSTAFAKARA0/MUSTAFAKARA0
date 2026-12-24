import { modul } from '@/i18n/cekirdek';

/** Kurumsal ve yasal sayfaların çerçevesi (components/content/content-page.tsx); metnin kendisi buraya girmez */
export const ICERIK = modul('site/icerik', {
  /** ** kalın yazar (MarkdownFragment) */
  taslakUyarisi:
    '**Önemli:** Bu metin genel bilgilendirme amaçlı bir taslaktır ve kesin hukuki tavsiye niteliği taşımaz. Yayında kullanılmadan önce **bir hukuk danışmanı tarafından doğrulanmalı**, köşeli parantez içindeki alanlar işletme bilgileriyle doldurulmalıdır.',
  sonGuncelleme: 'Son güncelleme: {tarih}',
});
