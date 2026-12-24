import type { Ceviri } from '@/i18n/cekirdek';
import type { SITE_SEKMELERI } from '@/i18n/tr/konsol/site-sekmeleri';

const en = {
  merkez: 'Site Control Centre',
  genel: 'General',
  marka: 'Brand',
  tema: 'Theme',
  alanAdi: 'Domain',
  ofisTasarimlari: 'Designs available to the office',
  odemeler: 'Payments',
  donemiUzat: 'Extend period',
  planVeAbonelik: 'Plan and subscription',
} satisfies Ceviri<typeof SITE_SEKMELERI>;
export default en;
