import type { Ceviri } from '@/i18n/cekirdek';
import type { ILETISIM_SAYFASI } from '@/i18n/tr/site/iletisim-sayfasi';

const en = {
  metaAciklama: 'Contact {ofis}: phone, WhatsApp, email, office address and opening hours.',
  yukleniyor: 'Loading the contact page',
  aciklama: 'Describe the property you are looking for, ask about a listing, or drop in to our office.',
  bizeYazin: 'Write to us',
  bizeYazinAciklama: 'Leave a message or tell us about the property you are looking for; our office will review your enquiry and get in touch.',
  bilgiler: 'Contact details',
  telefon: 'Phone',
  mesajGonderin: 'Send a message',
  eposta: 'Email',
  adres: 'Address',
  hizmetBolgesi: 'Area served',
  calismaSaatleri: 'Opening hours',
  ofisKonumu: 'Location of the {ofis} office',
} satisfies Ceviri<typeof ILETISIM_SAYFASI>;
export default en;
