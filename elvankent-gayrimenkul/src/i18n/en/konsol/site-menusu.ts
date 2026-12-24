import type { Ceviri } from '@/i18n/cekirdek';
import type { SITE_MENUSU } from '@/i18n/tr/konsol/site-menusu';

const en = {
  diger: '{ad}: more actions',
  goruntule: 'View site',
  ayarlar: 'Site settings',
  tema: 'Theme and appearance',
  sayfalar: 'Pages',
  seo: 'SEO',
  alanAdi: 'Domain',
  ozellikler: 'Advanced (features)',
  kapat: 'Take offline / maintenance mode',
} satisfies Ceviri<typeof SITE_MENUSU>;
export default en;
