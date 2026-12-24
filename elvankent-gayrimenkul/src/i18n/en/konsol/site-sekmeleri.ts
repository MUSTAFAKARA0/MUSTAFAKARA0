import type { Ceviri } from '@/i18n/cekirdek';
import type { SITE_SEKMELERI } from '@/i18n/tr/konsol/site-sekmeleri';

const en = {
  merkez: 'Website Control Centre',
  genel: 'General',
  marka: 'Brand',
  tema: 'Theme',
  renkler: 'Colours',
  tipografi: 'Typography',
  header: 'Header',
  anaSayfa: 'Home page',
  sayfalar: 'Pages',
  menu: 'Menu',
  footer: 'Footer',
  alanAdi: 'Domain',
  ozellikler: 'Features',
  gecmis: 'History',
  ofisTasarimlari: 'Designs available to the office',
  odemeler: 'Payments',
  donemiUzat: 'Extend period',
  planVeAbonelik: 'Plan and subscription',
} satisfies Ceviri<typeof SITE_SEKMELERI>;
export default en;
