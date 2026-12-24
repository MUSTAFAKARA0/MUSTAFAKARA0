import type { Ceviri } from '@/i18n/cekirdek';
import type { ILAN_ILETISIM } from '@/i18n/tr/site/ilan-iletisim';

const en = {
  whatsappSor: 'Ask on WhatsApp',
  arayinNo: 'Call {telefon}',
  arayin: 'Call us',
  ara: 'Call',
  talepTuru: 'Type of enquiry',
  bilgiAl: 'Enquire',
  randevu: 'Request a viewing',
  hizliIletisim: 'Quick contact',
  ilanNo: 'Listing no.: {no}',
  noKopyala: 'Copy listing number',
  kopyala: 'Copy',
  kopyalandi: 'Copied',
  kopyalanamadi: 'Not copied',
  noKopyalandi: 'Listing number copied',
  noKopyalanamadi: 'Could not copy; you can select the number and copy it yourself',
  ilanBolumleri: 'Listing sections',
} satisfies Ceviri<typeof ILAN_ILETISIM>;
export default en;
