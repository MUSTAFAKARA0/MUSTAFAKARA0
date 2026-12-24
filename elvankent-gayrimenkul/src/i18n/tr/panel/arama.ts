import { modul } from '@/i18n/cekirdek';

/** Panelde arama sonuçları (sunucu) */
export const PANEL_ARAMA = modul('panel/arama', {
  baslik: 'Arama',
  sonuclar: '“{q}” için sonuçlar',
  aciklama: 'İlan numarası, başlık, müşteri adı, telefon veya e-posta ile arayın.',
  kisa: 'Aramak için en az 2 karakter yazın',
  bos: 'Sonuç bulunamadı',
  bosAciklama: 'Farklı bir kelime veya ilan numarasıyla tekrar deneyin.',
  ilanlar: 'İlanlar ({n})',
  ilanYok: 'Eşleşen ilan yok',
  musteriler: 'Müşteriler ({n})',
  musteriYok: 'Eşleşen müşteri yok',
});
