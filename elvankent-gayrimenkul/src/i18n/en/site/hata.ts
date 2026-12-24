import type { Ceviri } from '@/i18n/cekirdek';
import type { HATA } from '@/i18n/tr/site/hata';

const en = {
  baslik: 'This page could not be loaded just now',
  aciklama: 'Something went wrong temporarily; what you were doing is not affected. Please try again in a few seconds or go back to the home page.',
  tekrarDene: 'Try again',
  anaSayfayaDon: 'Back to home',
  hataKodu: 'Error code: {kod}',
} satisfies Ceviri<typeof HATA>;
export default en;
