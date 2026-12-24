import type { Ceviri } from '@/i18n/cekirdek';
import type { KONSOL_GIRIS } from '@/i18n/tr/konsol/giris';

const en = {
  sayfa: 'Sign in',
  aciklama: 'Sign in with your platform administrator account.',
  ofisOturumu: 'This area is for platform administrators only. Your office panel session does not give access to the platform, and it will end when you sign in here.',
  konsol: 'Platform console',
  yalnizEkip: 'KARAYS team only',
  unuttumAciklama: 'Enter the email address of your platform administrator account and we will send you a password reset link.',
  giriseGit: 'Go to platform sign-in',
} satisfies Ceviri<typeof KONSOL_GIRIS>;
export default en;
