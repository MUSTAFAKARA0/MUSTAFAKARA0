import type { Ceviri } from '@/i18n/cekirdek';
import type { SITE_BILGISI } from '@/i18n/tr/konsol/site-bilgisi';

const en = {
  baglanti: 'The link must be a valid address starting with https://; spaces, quotation marks and < > \\ are not allowed.',
  telefon: 'Enter a valid phone number.',
  siteAdi: 'The website name must be at least 2 characters.',
  eposta: 'Enter a valid email address.',
} satisfies Ceviri<typeof SITE_BILGISI>;
export default en;
