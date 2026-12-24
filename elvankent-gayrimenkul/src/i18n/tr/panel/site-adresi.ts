import { modul } from '@/i18n/cekirdek';

/** Ofis sitesi kendi adresinde açılmıyorken gösterilen nedenler (modules/properties/site-links.ts); ilan, seçki, içerik ve SEO ekranları */
export const SITE_ADRESI = modul('panel/site-adresi', {
  bekleniyor: 'site adresi bekleniyor',
  ipucu: 'Ofis sitesi henüz kendi adresinde yayında değil; alan adı ayarlandığında bağlantı açılır.',
  not: 'Site adresi ayarlı değil',
  qrYok: 'Ofis sitenizin birincil alan adı henüz ayarlı değil; bu yüzden QR kod üretilmedi. Site yönetimi › Alan Adı bölümünden birincil alan adını ayarlayın.',
  qrYokYonetici: 'Ofis sitenizin birincil alan adı henüz ayarlı değil; bu yüzden QR kod üretilmedi. Birincil alan adının ayarlanması için ofis yöneticinize iletin.',
  paylasimYok: 'Ofis sitenizin birincil alan adı henüz ayarlı değil; bu yüzden paylaşım bağlantısı gösterilmiyor. Site yönetimi › Alan Adı bölümünden birincil alan adını ayarlayın.',
  paylasimYokYonetici: 'Ofis sitenizin birincil alan adı henüz ayarlı değil; bu yüzden paylaşım bağlantısı gösterilmiyor. Birincil alan adının ayarlanması için ofis yöneticinize iletin.',
});
