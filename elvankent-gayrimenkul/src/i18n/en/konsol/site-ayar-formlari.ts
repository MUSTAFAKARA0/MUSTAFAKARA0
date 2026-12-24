import type { Ceviri } from '@/i18n/cekirdek';
import type { SITE_AYAR_FORMLARI } from '@/i18n/tr/konsol/site-ayar-formlari';

const en = {
  kaydedildi: 'Saved.',
  siteDurumu: 'Website status',
  siteDurumuIpucu: 'In maintenance mode visitors see a short information page; the office panel keeps working. Takes effect immediately.',
  'durum.active': 'Live',
  'durum.maintenance': 'Maintenance mode',
  'durum.draft': 'Not live (coming soon)',
  mesaj: 'Message shown to visitors',
  mesajOrnek: 'We will be back shortly.',
  durumuKaydet: 'Save status',
  acik: 'On',
  kapali: 'Off',
  acikKucuk: 'on',
  kapaliKucuk: 'off',
  ozellikNotu: 'Feature changes take effect as soon as they are saved and are written to the system log.',
  ofisTasarimlari: 'Designs available to the office',
  izinKapali: 'This feature requires the 20261004000001_design_family_access migration to be applied to the database.',
  globalKapali: 'Switched off globally: not shown to the office',
  izinleriKaydet: 'Save permissions',
  aileSayisi: { one: '{n} family', other: '{n} families' },
  ofisYoneticisi: 'office admin',
  tasarimSekmesi: 'Website management › Design',
  ofisTasarimlariAciklama: 'Unlike the section above, this one does not change the website draft; it only sets which families the {yonetici} can see and apply on the {yer} tab of their own panel.',
  katalogKapali: 'To switch families on or off, the 20261004000001_design_family_access migration must be applied to the database.',
  'siralama.katalog': 'Catalogue order',
  'siralama.kullanim': 'Number of websites using it',
  katalogBos: 'No design family matches these filters. Clear the filters.',
  siteSayisi: { one: '{n} website', other: '{n} websites' },
  aileAcik: '{ad}: available for new websites and offices',
} satisfies Ceviri<typeof SITE_AYAR_FORMLARI>;
export default en;
