import type { Ceviri } from '@/i18n/cekirdek';
import type { LISTE } from '@/i18n/tr/site/liste';

const en = {
  sayfalama: 'Pagination',
  oncekiSayfa: 'Previous page',
  onceki: 'Previous',
  sonrakiSayfa: 'Next page',
  sonraki: 'Next',
  sayfaNo: 'Page {no}',
  sayfaliBaslik: '{baslik} – Page {no}',
  ilanBulunamadi: 'Listing not found',
  ilanYokBaslik: 'We could not find that property.',
  ilanYokAciklama: 'This listing may have been withdrawn or sold. You can browse our current listings.',
  favorilerim: 'My favourites',
  favorilerMeta: 'Listings you have added to your favourites.',
  favorilerAciklama: 'Listings you like are saved on this device; no account needed.',
  favorilerYukleniyor: 'Loading favourites',
  karsilastirma: 'Compare listings',
  karsilastirmaMeta: 'Compare the listings you choose side by side by price, area, rooms, floor, building age and features.',
  karsilastirmaAciklama: 'You can compare up to 4 listings side by side. Add them with “Compare” on the listing cards.',
  karsilastir: 'Compare',
  ilanlarYukleniyor: 'Loading listings',
  ilanYukleniyor: 'Loading listing',
  bolgelerYukleniyor: 'Loading areas',
} satisfies Ceviri<typeof LISTE>;
export default en;
