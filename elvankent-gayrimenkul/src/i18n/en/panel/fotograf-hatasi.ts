import type { Ceviri } from '@/i18n/cekirdek';
import type { FOTOGRAF_HATASI } from '@/i18n/tr/panel/fotograf-hatasi';

const en = {
  bicim: 'This file format is not supported. Upload a JPG, PNG, WEBP or AVIF file.',
  bozuk: 'The file could not be read. The image may be damaged or in an unsupported format.',
  cozunurluk: 'The resolution of this image is too high (100 megapixels maximum).',
  heic: 'HEIC files cannot be processed on the server. Please save the photo as a JPEG and upload it again.',
  boyutsuz: 'The image dimensions could not be read.',
  bicimCozunurlugu: 'The resolution of this image is too high for its file format (65 megapixels maximum). Save the photo as a standard JPEG and upload it again.',
  kucuk: 'The image is too small ({en}×{boy}). It must be at least {enAz}×{boyAz} pixels.',
  orijinalYok: 'The original file was not found in storage; the upload may not have finished.',
  sinir: 'The file is over the 50 MB limit.',
  islenemedi: 'The image could not be processed.',
  varyant: 'The resized versions could not be saved.',
  sonlandirilamadi: 'The photo could not be processed completely.',
  kota: 'The storage quota is full.',
} satisfies Ceviri<typeof FOTOGRAF_HATASI>;
export default en;
