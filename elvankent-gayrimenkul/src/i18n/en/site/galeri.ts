import type { Ceviri } from '@/i18n/cekirdek';
import type { GALERI } from '@/i18n/tr/site/galeri';

const en = {
  altMetin: '{baslik} – photo {no}',
  bolge: 'Photos: {baslik}',
  bizeYazin: 'Ask us for photos',
  tamEkranAc: 'Photo {no} of {toplam} – open full screen',
  tamEkranAcKisa: 'Photo {no} – open full screen',
  oncekiSlayt: 'Previous slide',
  sonrakiSlayt: 'Next slide',
  tumunuGor: 'See all photos (+{adet})',
  gizliFotograf: 'more',
  tumFotograflar: 'All photos',
  tumFotograflarAdet: 'All photos ({adet})',
  buyut: 'Enlarge',
  oncekiFotograf: 'Previous photo',
  sonrakiFotograf: 'Next photo',
  kucukResimler: 'Thumbnails',
  fotografNo: 'Photo {no}',
  sayac: 'Photo {no} of {toplam}',
  yakinlastir: 'Zoom in',
  uzaklastir: 'Zoom out',
  tamEkran: 'Full screen',
  tamEkrandanCik: 'Exit full screen',
  kapat: 'Close gallery',
  yardim:
    'Use the left and right arrow keys to move between photos, plus and minus to zoom, F for full screen and Esc to close. On a touchscreen, swipe to move between photos, and pinch or double-tap to zoom.',
} satisfies Ceviri<typeof GALERI>;
export default en;
