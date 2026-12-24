import { modul } from '@/i18n/cekirdek';

/** Randevular sayfası (app/admin/(panel)/randevular); yalnız sunucuda okunur. Pencere ve düğmeler: panel/randevu-formu */
export const RANDEVULAR = modul('panel/randevular', {
  baslik: 'Randevular',
  ofisPaneli: 'Ofis paneli',
  paketDisi: 'Randevu yönetimi planınızda bulunmuyor',
  paketDisiAciklama: 'Gösterim randevularını yönetmek için planınızı yükseltin.',
  aciklama: 'Web sitesinden gelen gösterim talepleri ve ekibinizin oluşturduğu randevular.',
  yeni: 'Yeni randevu',
  gorunum: 'Randevu görünümü',
  'gorunum.upcoming': 'Yaklaşan',
  'gorunum.past': 'Geçmiş',
  'gorunum.cancelled': 'İptal edilen',
  yaklasanYok: 'Yaklaşan randevu yok',
  kayitYok: 'Kayıt yok',
  bosAciklama: 'İlan sayfasındaki “Randevu talep et” formundan gelen talepler burada görünür.',
  dakika: '{n} dk',
  musteri: 'Müşteri',
  genelGorusme: 'Genel görüşme',
  sorumlu: 'Sorumlu: {ad}',
  talebiAc: 'Talebi aç',
});
