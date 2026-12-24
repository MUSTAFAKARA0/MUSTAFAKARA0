import type { Ceviri } from '@/i18n/cekirdek';
import type { AYAR_ISLEM } from '@/i18n/tr/panel/ayar-islem';

const en = {
  ayarYok: 'Settings not found.',
  siteKaydedildi: 'Home page text saved to the draft; it appears on your website when you publish. Listing setting saved.',
  demoKismen: 'Demo listings moved: {tasinan}. Could not be moved: {n}.',
  demoTasindi: 'Demo listings moved to the bin.',
  adresSiniri: 'You can add up to 5 email addresses.',
  adresGecersiz: 'Enter valid email addresses.',
  bildirimKaydedildi: 'Notification settings saved.',
  yapilandirmaEksik: 'Server configuration is missing.',
  testSiniri: 'Only one test email can be sent per minute.',
  adresYok: 'First save an email address to receive notifications.',
  epostaKapali: 'Email sending is not set up (EMAIL_PROVIDER, RESEND_API_KEY, EMAIL_FROM).',
  testGitmedi: 'The test email could not be sent. Check the provider settings and the sender domain verification.',
  testGitti: 'Test email sent.',
  ozetAcildi: 'Morning summary turned on.',
  ozetKapatildi: 'Morning summary turned off.',
} satisfies Ceviri<typeof AYAR_ISLEM>;
export default en;
