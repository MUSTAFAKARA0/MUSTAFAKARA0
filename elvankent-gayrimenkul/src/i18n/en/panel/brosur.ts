import type { Ceviri } from '@/i18n/cekirdek';
import type { BROSUR } from '@/i18n/tr/panel/brosur';

const en = {
  baslik: 'Listing brochure',
  paketDisi: 'PDF brochures are not included in your plan',
  paketDisiAciklama: 'Upgrade your plan to use this feature.',
  qrsiz: '{neden} You can print the brochure without a QR code.',
  ilanaDon: 'Back to the listing',
  yazdirmaNotu: 'In the print window, you can choose “Save as PDF”.',
  yazdir: 'Print / PDF',
  brosurDili: 'Brochure language',
} satisfies Ceviri<typeof BROSUR>;
export default en;
