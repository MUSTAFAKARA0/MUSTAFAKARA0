import type { Ceviri } from '@/i18n/cekirdek';
import type { BROSUR_METNI } from '@/i18n/tr/panel/brosur-metni';

const en = {
  ilanNo: 'Listing no. {no}',
  metinTurkce: 'The title and description of this listing are in Turkish.',
  ozellikler: 'Features:',
  qrAdi: 'QR code of the listing page',
  qrNotu: 'Scan for all photos, the location and up-to-date details.',
  demo: 'DEMO LISTING: does not represent a real property.',
  uyari: 'The information in this brochure is for guidance only; title deed, zoning and other official details must be confirmed with the relevant authorities before any transaction. Prepared on {tarih}.',
} satisfies Ceviri<typeof BROSUR_METNI>;
export default en;
