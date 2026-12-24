import type { Ceviri } from '@/i18n/cekirdek';
import type { IKI_ADIM } from '@/i18n/tr/panel/dogrulama';

const en = {
  baslik: 'Two-step verification',
  farkliHesap: 'Sign in with a different account',
  kod: 'Verification code',
  korunuyor: 'Your account is protected by two-step verification.',
  telefonYokPlatform: 'If you cannot access your phone, the factor can be reset under Supabase › Authentication › Users.',
  telefonYok: 'If you cannot access your phone, ask the office owner to reset your two-step verification.',
  kurulumAciklama: 'In addition to your password, you will enter a code from an app on your phone.',
  kodIpucu: 'The 6-digit code shown in the authenticator app on your phone. It changes every 30 seconds.',
  dogrulaDevam: 'Verify and continue',
  zorunluPlatform: 'KARAYS platform policy requires you to set up two-step verification before you continue to the console.',
  zorunlu: 'Your office security policy requires you to set up two-step verification before you continue to the panel.',
  adim1: 'Install an authenticator app on your phone (e.g. Google Authenticator, Microsoft Authenticator or your password manager).',
  adim2: 'Scan the QR code shown in the next step with the app.',
  adim3: 'Enter the 6-digit code shown in the app.',
  kurulumaBasla: 'Start setup',
  acildi: 'Two-step verification is on.',
  qrKodu: 'QR code for the authenticator app',
  tarayamiyorum: 'I cannot scan the QR code',
  elleGir: 'In the app, choose “enter key manually” and type this code:',
  anahtariKopyala: 'Copy key',
  kopyalandi: 'Key copied.',
  uygulamadakiKod: 'Code from the app',
  kurulumuTamamla: 'Finish setup',
} satisfies Ceviri<typeof IKI_ADIM>;
export default en;
