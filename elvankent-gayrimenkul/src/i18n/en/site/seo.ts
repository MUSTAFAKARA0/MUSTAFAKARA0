import type { Ceviri } from '@/i18n/cekirdek';
import type { SEO } from '@/i18n/tr/site/seo';

const en = {
  siteBaslik: '{ad} | Properties for sale and for rent',
  siteAciklama: '{ad}: apartments, villas, commercial properties and land for sale and for rent.',
  siteAciklamaBolge: '{ad}: apartments, villas, commercial properties and land for sale and for rent in {bolge}.',
  gorselBaslik: 'Properties for sale and for rent',
  gorselAciklama: 'Apartments, villas, commercial properties and land for sale and for rent in {bolge}',
  satildi: 'Sold',
  kiralandi: 'Rented',
  demoIlan: 'Demo listing',
} satisfies Ceviri<typeof SEO>;
export default en;
