import type { Ceviri } from '@/i18n/cekirdek';
import type { SITE_ADRESI } from '@/i18n/tr/panel/site-adresi';

const en = {
  bekleniyor: 'website address not set',
  ipucu: 'Your office website is not live at its own address yet; the link will work once the domain is set up.',
  not: 'Website address not set',
  qrYok: 'Your office website does not have a primary domain yet, so no QR code was created. Set the primary domain in Website management › Domain.',
  qrYokYonetici: 'Your office website does not have a primary domain yet, so no QR code was created. Ask your office manager to set the primary domain.',
  paylasimYok: 'Your office website does not have a primary domain yet, so no sharing link is shown. Set the primary domain in Website management › Domain.',
  paylasimYokYonetici: 'Your office website does not have a primary domain yet, so no sharing link is shown. Ask your office manager to set the primary domain.',
} satisfies Ceviri<typeof SITE_ADRESI>;
export default en;
