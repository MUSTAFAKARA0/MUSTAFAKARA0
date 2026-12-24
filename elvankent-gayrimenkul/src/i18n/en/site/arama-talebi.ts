import type { Ceviri } from '@/i18n/cekirdek';
import type { ARAMA_TALEBI } from '@/i18n/tr/site/arama-talebi';

const en = {
  'adim.0': 'What are you looking for?',
  'adim.1': 'Where, and on what budget?',
  'adim.2': 'Your contact details',
  formAdimlari: 'Form steps',
  adimSirada: 'Step {sira}: {ad}',
  adimSimdi: 'Step {sira}: {ad} (current)',
  adimTamam: 'Step {sira}: {ad} (completed)',
  tamSayiOrnekli: 'Enter a whole number (e.g. 4,500,000).',
  tamSayi: 'Enter a whole number.',
  gelismis: 'More preferences (optional)',
  secili: '{n} selected',
  ulasim: 'So that we can reach you, enter a phone number {veya} an email address (at least one).',
  veya: 'or',
  eklemek: 'Anything you would like to add',
  pazarlama: 'I agree to be contacted about new listings and promotions. (Optional; you do not need this to answer my enquiry.)',
  bosBirak: 'You can leave blank anything you are not sure about.',
  baglantiYok: 'We could not connect. Please try again or call us.',
  geri: 'Back',
  ileri: 'Next',
  // Kısa: 360 px'te Back düğmesiyle aynı satıra sığar
  talebiGonder: 'Send',
} satisfies Ceviri<typeof ARAMA_TALEBI>;
export default en;
