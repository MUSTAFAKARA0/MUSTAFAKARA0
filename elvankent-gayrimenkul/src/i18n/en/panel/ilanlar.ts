import type { Ceviri } from '@/i18n/cekirdek';
import type { ILANLAR } from '@/i18n/tr/panel/ilanlar';

const en = {
  baslik: 'Listings',
  yeniIlan: 'New listing',
  duzenleBaslik: 'Edit listing',
  ofisPaneli: 'Office panel',
  tumu: 'All',
  copKutusu: 'Bin',
  ozet: 'Listings: {toplam} · Published: {yayinda}',
  ozetSonuclu: 'Listings: {toplam} · Published: {yayinda} · Results: {sonuc}',
  durumGezintisi: 'Listing status',
  copAciklama: 'Listings in the bin are not shown on the website. You can restore them or delete them permanently.',
  suzgecBos: 'No listings match these filters',
  copBos: 'The bin is empty',
  bos: 'No listings yet',
  bosAciklama: 'Change the filters or add a new listing.',
  yeniAciklama: 'Start with the basics. We create a draft, then take you through location, features, photos and publishing. All changes are saved automatically.',
  uygunMusteriler: 'Matching clients',
  uygunMusterilerAciklama: 'Active search criteria that match this listing. You only see clients you have access to; contact details are not shown here.',
} satisfies Ceviri<typeof ILANLAR>;
export default en;
