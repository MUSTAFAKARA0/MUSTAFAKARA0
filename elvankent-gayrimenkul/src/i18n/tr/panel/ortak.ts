import { modul } from '@/i18n/cekirdek';

/** Panelin birlikte kullanılan parçaları: eylem düğmesi, anında kaydedilen seçim, boş liste, gezinti, hata ekranı, mini grafik, durum rozeti. P2–P6 ortak sözcükleri buradan okur */
export const PANEL_ORTAK = modul('panel/ortak', {
  islemTamam: 'İşlem tamamlandı.',
  kaydedildi: 'Kaydedildi.',
  secilmedi: 'Seçilmedi',
  secin: 'Seçin',
  tumu: 'Tümü',
  hepsi: 'Tümü',
  tekrarDene: 'Tekrar dene',
  paneleDon: 'Panele dön',
  suzgecBos: 'Bu filtrelere uyan kayıt yok',
  suzgecBosAciklama: 'Filtreleri değiştirmeyi veya temizlemeyi deneyin.',
  suzgecTemizle: 'Filtreleri temizle',
  sayfaBolumleri: 'Bu sayfadaki bölümler',
  sayfaYolu: 'Sayfa yolu',
  copKutusunda: 'Çöp kutusunda',
  veriYetersiz: 'Henüz yeterli veri yok',
  grafikOzeti: '{adet} nokta; en düşük {enAz}, en yüksek {enCok}, son değer {son}',
  yuzde: '%{oran}',
  hataBaslik: 'Bu ekran şu anda yüklenemedi',
  hataAciklama: 'Geçici bir sorun oluştu. Kaydedilmiş verileriniz etkilenmedi. Tekrar deneyebilir veya ana ekrana dönebilirsiniz.',
  hataKodu: 'Hata kodu: {kod}',
});
