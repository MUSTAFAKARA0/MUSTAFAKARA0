import { modul } from '@/i18n/cekirdek';

/** Talep Radar haritası (istemci) */
export const RADAR_HARITASI = modul('panel/radar-haritasi', {
  bos: 'Haritada gösterilecek bölge yok: yalnız en az 5 tekil müşterisi olan bölgeler çizilir.',
  etiket: 'Talep haritası: {sayi} {duzey}; aynı sayılar tablodadır',
  not: 'Daire alanı müşteri sayısıyla orantılıdır (büyük değerlerde üst sınırlı); <5 ve 0 olan bölgeler çizilmez.',
  konumsuz: 'Haritada konumu tanımsız bölgeler ({n})',
  daire: '{ad}: {n} müşteri',
  yuklenemedi: 'Harita görüntüsü şu anda yüklenemiyor. Daireler ve tablo yine de doğrudur.',
});
