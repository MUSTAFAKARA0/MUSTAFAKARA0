import type { Ceviri } from '@/i18n/cekirdek';
import type { ILETISIM } from '@/i18n/tr/ortak/iletisim';

const en = {
  whatsappIlan: 'Hello, I would like more information about the property "{baslik}".\nListing no.: {no}',
  ozelVeriZiyaretci: 'Please do not include sensitive personal details here, such as your health, religion or ethnic origin.',
  ozelVeriEkip: 'Do not enter sensitive personal data here, such as health, religion, ethnic origin or criminal convictions (KVKK, Article 6).',
} satisfies Ceviri<typeof ILETISIM>;
export default en;
