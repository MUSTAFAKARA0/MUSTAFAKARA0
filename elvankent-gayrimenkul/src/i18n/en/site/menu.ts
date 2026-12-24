import type { Ceviri } from '@/i18n/cekirdek';
import type { MENU } from '@/i18n/tr/site/menu';

const en = {
  satilik: 'For sale',
  kiralik: 'For rent',
  bolgeler: 'Areas',
  hizmetler: 'Services',
  rehber: 'Guides',
  hakkimizda: 'About us',
  iletisim: 'Contact',
  ilanlar: 'Listings',
  satilikDaire: 'Apartments for sale',
  kiralikDaire: 'Apartments for rent',
  satilikVilla: 'Villas for sale',
  arsa: 'Land',
  ticari: 'Commercial property',
  tumIlanlar: 'All listings',
  tumBolgeler: 'All areas',
  kurumsal: 'Company',
  hizmetlerimiz: 'Our services',
  degerleme: 'Request a valuation',
  kvkk: 'Data protection (KVKK)',
  gizlilik: 'Privacy',
  cerezler: 'Cookies',
  kosullar: 'Terms of use',
} satisfies Ceviri<typeof MENU>;
export default en;
