import type { Ceviri } from '@/i18n/cekirdek';
import type { TALEP_SONUCU } from '@/i18n/tr/site/talep-sonucu';

const en = {
  'basari.contact': 'We have received your message. We will get back to you as soon as possible.',
  'basari.listing': 'We have received your enquiry. We will contact you about the listing as soon as possible.',
  'basari.appointment': 'We have received your viewing request. We will contact you to confirm availability.',
  'basari.valuation': 'We have received your valuation request. We will review the details and contact you.',
  'basari.arama': 'We have received your enquiry. We will contact you about properties that match what you are looking for.',
  'basari.aramaKisa': 'We have received your enquiry. We will contact you about suitable properties.',
  cokHizli: 'The form was sent too quickly. Please wait a few seconds and try again.',
  isaretliAlanlar: 'Please check the highlighted fields.',
  yenileyin: 'The form was not sent. Refresh the page and try again.',
  kullanilamiyor: 'The form is not available at the moment. Please reach us by phone or WhatsApp.',
  kabulEtmiyor: 'This office is not accepting online enquiries at the moment. Please get in touch by phone.',
  randevuKapali: 'Online viewing requests are not available at the moment. Please call us.',
  cokSayida: 'You have sent several enquiries in a short time. Please try again later or call us.',
  randevuZamani: 'Choose a time at least 1 hour from now and no more than 120 days ahead.',
  gecerliTarih: 'Choose a valid date.',
  gonderilemedi: 'Your enquiry could not be sent. Please try again or call us.',
  aramaGecersiz: 'Something in your search details is not valid. Please check them.',
} satisfies Ceviri<typeof TALEP_SONUCU>;
export default en;
