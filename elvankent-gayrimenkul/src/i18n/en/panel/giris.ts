import type { Ceviri } from '@/i18n/cekirdek';
import type { GIRIS } from '@/i18n/tr/panel/giris';

const en = {
  eposta: 'Email',
  sifre: 'Password',
  sifreyiGizle: 'Hide password',
  sifreyiGoster: 'Show password',
  sifremiUnuttum: 'Forgot password',
  girisYap: 'Sign in',
  baglantiGonder: 'Send link',
  giriseDon: 'Back to sign in',
  yeniSifre: 'New password',
  yeniSifreTekrar: 'New password (again)',
  sifreIpucu: 'At least 10 characters, including letters and numbers.',
  sifreyiKaydet: 'Save password',
  paneleDevam: 'Continue to the panel',
  zayif: 'Weak',
  orta: 'Medium',
  guclu: 'Strong',
} satisfies Ceviri<typeof GIRIS>;
export default en;
