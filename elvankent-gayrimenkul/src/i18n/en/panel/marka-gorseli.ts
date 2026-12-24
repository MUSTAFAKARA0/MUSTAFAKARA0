import type { Ceviri } from '@/i18n/cekirdek';
import type { MARKA_GORSELI } from '@/i18n/tr/panel/marka-gorseli';

const en = {
  kaldirilamadi: 'The image could not be removed.',
  ulasilamadi: 'The server could not be reached.',
  yuklenemedi: 'The image could not be uploaded. Please try again.',
  guncellendi: '{ad} updated.',
  baglanti: 'The server could not be reached. Check your internet connection and try again.',
  onizleme: '{ad} preview',
  gorselYok: 'No image',
  degistir: 'Replace',
  yukle: 'Upload',
  kaldir: 'Remove',
  yukleniyor: 'Uploading: {ad}',
  kaldirBaslik: '{ad}: remove this image?',
  kaldirAciklama: 'The site will use its default look. You can upload a new image later.',
  turGecersiz: 'Invalid image type.',
  kaldirildi: '{ad} removed.',
  svgYalnizLogo: 'SVG is only accepted for the logo and site icon. Upload a JPG, PNG or WEBP here.',
  svgDonusmedi: 'This SVG could not be converted. Save the logo as a PNG and upload it.',
  svgBuyuk: 'The SVG file is too large (1 MB maximum).',
  svgGuvenlik: 'This SVG file was not accepted for security reasons (it contains a script, an external link or embedded content). Upload a plain SVG or a PNG.',
} satisfies Ceviri<typeof MARKA_GORSELI>;
export default en;
