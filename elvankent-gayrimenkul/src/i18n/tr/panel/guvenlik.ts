import { modul } from '@/i18n/cekirdek';

/** Güvenlik ve işlem kayıtları ekranı (sunucu); olay metinleri panel/denetim'dedir */
export const GUVENLIK = modul('panel/guvenlik', {
  baslik: 'Güvenlik ve işlem kayıtları',
  aciklama: 'Kim, ne zaman, hangi kayıtta ne yaptı. Kayıtlar değiştirilemez; şifre ve oturum bilgisi tutulmaz. Kayıtlar 2 yıl saklanır.',
  suzgecler: 'Kayıt filtreleri',
  ara: 'Kayıtta ara',
  araOrnek: 'İlan, kişi, içerik adı',
  kategori: 'Kategori',
  tumIslemler: 'Tüm işlemler',
  kisi: 'Kişi',
  tumKisiler: 'Tüm kişiler',
  kullanici: 'Kullanıcı',
  tarih: 'Tarih',
  tumZamanlar: 'Tüm zamanlar',
  son24: 'Son 24 saat',
  sonGun: 'Son {n} gün',
  filtrele: 'Filtrele',
  temizle: 'Temizle',
  bosSuzgec: 'Bu filtrelere uygun kayıt yok',
  bos: 'Henüz kayıt yok',
  kayitSayisi: '{n} kayıt',
});
