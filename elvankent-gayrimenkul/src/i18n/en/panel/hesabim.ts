import type { Ceviri } from '@/i18n/cekirdek';
import type { HESABIM } from '@/i18n/tr/panel/hesabim';

const en = {
  baslik: 'My account',
  sifreGerekli: 'You need to change your password. Set a new password of your own before you go to other parts of the panel.',
  sifreDegistir: 'Change password',
  sifreAciklama: 'Choose a strong password that you do not use on other websites.',
  ikiAdim: 'Two-step verification',
  ikiAdimAciklama: 'When you sign in, you enter your password and a code from the authenticator app on your phone. Even if someone gets hold of your account, they cannot access the panel.',
  acik: 'On',
  kapali: 'Off',
  zorunlu: 'Office policy: required',
  kapatBaslik: 'Turn off two-step verification?',
  kapatAciklama: 'Your account will be protected only by your password.',
  kapat: 'Turn off',
  kur: 'Set up',
  bildirimler: 'Notifications',
  bildirimlerAciklama: 'Email preferences for {ofis}. Notifications inside the panel are always on.',
  kisisel: 'Personal details',
  rolunuz: 'Your role and permissions',
} satisfies Ceviri<typeof HESABIM>;
export default en;
