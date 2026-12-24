import { modul } from '@/i18n/cekirdek';

/** Site geneli üst veri ve paylaşım görselleri (modules/seo, og rotaları); yalnız sunucuda okunur */
export const SEO = modul('site/seo', {
  siteBaslik: '{ad} | Satılık ve kiralık gayrimenkuller',
  siteAciklama: '{ad}: satılık ve kiralık daire, villa, ticari gayrimenkul ve arsa ilanları.',
  siteAciklamaBolge: '{ad}: {bolge} satılık ve kiralık daire, villa, ticari gayrimenkul ve arsa ilanları.',
  gorselBaslik: 'Satılık ve kiralık gayrimenkuller',
  gorselAciklama: '{bolge} satılık ve kiralık daire, villa, ticari gayrimenkul ve arsa ilanları',
  satildi: 'Satıldı',
  kiralandi: 'Kiralandı',
  demoIlan: 'Demo ilan',
});
