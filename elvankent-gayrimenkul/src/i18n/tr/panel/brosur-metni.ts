import { modul } from '@/i18n/cekirdek';

/** Yazdırılan ilan broşürünün kendi metni (yalnız sunucuda): dili araç çubuğundan seçilir, panelin dilinden bağımsızdır. Alan adları: site/ilan-alanlari */
export const BROSUR_METNI = modul('panel/brosur-metni', {
  ilanNo: 'İlan no {no}',
  /** Yalnız İngilizce broşürde, ilanın İngilizcesi yazılmamışsa görünür */
  metinTurkce: 'Bu ilanın başlığı ve açıklaması Türkçedir.',
  ozellikler: 'Özellikler:',
  qrAdi: 'İlan sayfasının QR kodu',
  qrNotu: 'Tüm fotoğraflar, konum ve güncel bilgiler için okutun.',
  demo: 'DEMO İLAN: Gerçek bir gayrimenkulü temsil etmez.',
  uyari: 'Bu broşürdeki bilgiler bilgilendirme amaçlıdır; tapu, imar ve diğer resmi bilgiler işlem öncesinde ilgili kurumlardan teyit edilmelidir. Hazırlanma tarihi: {tarih}.',
});
