import { modul } from '@/i18n/cekirdek';

/** İlan broşürünün panel kısmı: araç çubuğu ve paket kartı. Yazdırılan broşürün metni ayrıdır (panel/brosur-metni) */
export const BROSUR = modul('panel/brosur', {
  baslik: 'İlan broşürü',
  paketDisi: 'PDF broşür planınızda bulunmuyor',
  paketDisiAciklama: 'Bu özelliği kullanmak için planınızı yükseltin.',
  qrsiz: '{neden} Broşürü QR kodsuz yazdırabilirsiniz.',
  ilanaDon: 'İlana dön',
  yazdirmaNotu: 'Yazdırma penceresinde “PDF olarak kaydet” seçeneğini kullanabilirsiniz.',
  yazdir: 'Yazdır / PDF',
  /** Yalnız panel dili ya da ofis sitesinin İngilizcesi açıkken */
  brosurDili: 'Broşür dili',
});
