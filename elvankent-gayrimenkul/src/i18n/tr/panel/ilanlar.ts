import { modul } from '@/i18n/cekirdek';

/** İlan listesi, yeni ilan ve ilan düzenleme sayfaları (app/admin/(panel)/ilanlar); yalnız sunucuda okunur */
export const ILANLAR = modul('panel/ilanlar', {
  baslik: 'İlanlar',
  yeniIlan: 'Yeni ilan',
  duzenleBaslik: 'İlan düzenle',
  ofisPaneli: 'Ofis paneli',
  tumu: 'Tümü',
  copKutusu: 'Çöp kutusu',
  ozet: '{toplam} ilan · {yayinda} yayında',
  ozetSonuclu: '{toplam} ilan · {yayinda} yayında · {sonuc} sonuç',
  durumGezintisi: 'İlan durumu',
  copAciklama: 'Çöp kutusundaki ilanlar sitede görünmez. Geri yükleyebilir veya kalıcı olarak silebilirsiniz.',
  suzgecBos: 'Bu filtrelere uygun ilan yok',
  copBos: 'Çöp kutusu boş',
  bos: 'Henüz ilan eklenmemiş',
  bosAciklama: 'Filtreleri değiştirerek veya yeni ilan ekleyerek devam edebilirsiniz.',
  yeniAciklama: 'Önce temel bilgileri girin; taslak oluşturulur ve sihirbaz sizi konum, özellikler, fotoğraflar ve yayın adımlarından geçirir. Tüm değişiklikler otomatik kaydedilir.',
  uygunMusteriler: 'Uygun müşteriler',
  uygunMusterilerAciklama: 'Bu ilana uyan etkin arama kriterleri. Yalnız görme yetkiniz olan müşteriler gösterilir; iletişim bilgisi burada yer almaz.',
});
