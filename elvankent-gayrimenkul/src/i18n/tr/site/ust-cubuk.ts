import { modul } from '@/i18n/cekirdek';

/** Tarayıcıda çalışan çerçeve parçaları: layout/header-client.tsx (menü, simgeler) ve layout/site-extras.tsx */
export const UST_CUBUK = modul('site/ust-cubuk', {
  anaMenu: 'Ana menü',
  karsilastirmaListesi: { other: 'Karşılaştırma listesi ({n} ilan)' },
  favorilerim: 'Favorilerim',
  favorilerimSayili: { other: 'Favorilerim ({n} ilan)' },
  arayin: 'Arayın',
  whatsapptanYazin: "WhatsApp'tan yazın",
  whatsappIleYazin: 'WhatsApp ile yazın',
  bizeUlasin: 'Bize ulaşın',
  menuyuAc: 'Menüyü aç',
  siteMenusu: 'Site menüsü',
  mobilMenu: 'Mobil menü',
  karsilastir: 'Karşılaştır',
  /** Sayı kalın yazılır (lib/sayi-metni.ts) */
  karsilastirmada: { other: '{n} ilan karşılaştırmada' },
  enFazla: '(en fazla 4)',
  listeyiTemizle: 'Karşılaştırma listesini temizle',
});
