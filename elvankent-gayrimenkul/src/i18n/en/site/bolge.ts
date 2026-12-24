import type { Ceviri } from '@/i18n/cekirdek';
import type { BOLGE } from '@/i18n/tr/site/bolge';

const en = {
  metaAciklama: '{ofis} area guides: current listings and price ranges based on live listings.',
  bolgeRehberi: 'Area guide',
  aciklama: 'Current listings in the areas we work in, with price ranges calculated from live listings.',
  bosBaslik: 'No area pages yet',
  bosAciklama: 'There are no published area guides at the moment. You can browse our current listings instead.',
  yayindaIlan: { one: '{n} live listing', other: '{n} live listings' },
  ilcelereGore: 'Listings by district',
  bolgeBaslik: 'Property for sale and for rent in {bolge}',
  bolgeMeta: 'Current listings in {bolge}, with price ranges calculated from live listings.',
  fiyatAraliklari: 'Price ranges in {bolge}',
  tutar: '{birim}{sayi}',
  medyan: 'median',
  aralik: 'Range: {enAz} – {enCok}',
  m2Medyani: 'median price per m²: {tutar}',
  azIlan: 'A price range is shown once there are at least 3 live listings of the same type in this area.',
  hesapNotu: 'These figures are calculated automatically from the prices of our own live listings only; they do not represent the general market average for the area.',
  bolgeIlanlari: 'Listings in {bolge}',
  tumIlanlari: 'All listings in {bolge} ({adet}) →',
  sss: 'Frequently asked questions',
  harita: 'Map of {bolge}',
  haritaEtiketi: '{bolge} area',
} satisfies Ceviri<typeof BOLGE>;
export default en;
