import { modul } from '@/i18n/cekirdek';

/** Harita bileşenleri ve liste ↔ harita görünümü (tarayıcıda) */
export const HARITA = modul('site/harita', {
  yuklenemiyor: 'Harita görüntüsü şu anda yüklenemiyor. Konum işareti yine de doğrudur.',
  ilanlarinHaritasi: 'İlanların haritası',
  fiyatSorunuz: 'Fiyat sorunuz',
  /** Kısa fiyat işareti: 18,5 M ₺ · 32 B ₺ */
  milyon: '{sayi} M {simge}',
  bin: '{sayi} B {simge}',
  sade: '{sayi} {simge}',
  yaklasikKonum: '{fiyat} · yaklaşık konum',
  gorunum: 'Görünüm',
  liste: 'Liste',
  haritaAdet: 'Harita ({adet})',
  sonuclar: 'Sonuçlar',
  haritadaYok: '· haritada yok',
  konumYok: 'Bu sonuçlar için haritada gösterilebilecek konum yok.',
});
