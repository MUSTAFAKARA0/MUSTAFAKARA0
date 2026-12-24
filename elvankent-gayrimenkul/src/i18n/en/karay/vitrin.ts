import type { Ceviri } from '@/i18n/cekirdek';
import type { KARAY_VITRIN } from '@/i18n/tr/karay/vitrin';

const en = {
  yukleniyor: 'Loading the theme showcase',
  temaSecin: 'Choose a theme',
  seciliTema: 'Selected theme',
  duzen: 'Hero',
  dugme: 'Button',
  kart: 'Card',
  ustBolum: 'Header',
  altBolum: 'Footer',
  'duzen.overlay': 'Over the image',
  'duzen.centered': 'Centred',
  'duzen.split': 'Split',
  'dugme.rounded': 'Rounded',
  'dugme.pill': 'Pill',
  'dugme.square': 'Square',
  'kart.elevated': 'Shadowed',
  'kart.outline': 'Outlined',
  'kart.flat': 'Flat',
  'ton.light': 'Light',
  'ton.dark': 'Dark',
  'ton.brand': 'Brand colour',
  ornekOfis: 'Sample Agency',
  cerceveBasligi: '{ad} theme · sample site',
  onizlemeAdi: 'Sample site preview in the {ad} theme',
  videoAdi: '{marka} product tour: a client message on its way from enquiry to presentation, appointment and sales follow-up (in Turkish)',
  videoYok: 'Your browser does not support video playback.',
  videoIndir: 'Download the video',
} satisfies Ceviri<typeof KARAY_VITRIN>;
export default en;
