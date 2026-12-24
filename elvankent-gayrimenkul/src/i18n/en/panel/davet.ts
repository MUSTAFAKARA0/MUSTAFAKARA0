import type { Ceviri } from '@/i18n/cekirdek';
import type { DAVET } from '@/i18n/tr/panel/davet';

const en = {
  kontrol: 'Checking the invitation…',
  reddedildi: 'You declined the invitation. You were not added to the team, and this link can no longer be used.',
  giriseGit: 'Go to sign in',
  rolDaveti: 'invited you to join their team as {rol}.',
  hesapVar: 'You already have a KARAYS account with this email. To accept the invitation, enter your current password. If you do not accept, you will not be added to the team.',
  hesapYok: 'To accept the invitation, set a password for your account. If you do not accept, no account is created and you will not be added to the team.',
  sifreniz: 'Your password',
  kod: 'Verification code',
  kodIpucu: 'Two-step verification is on for your account: enter the 6-digit code from your authenticator app.',
  kabul: 'Accept invitation',
  kabulEtkinlestir: 'Accept and activate my account',
  reddet: 'Decline invitation',
  etkinlestir: 'Activate my account',
} satisfies Ceviri<typeof DAVET>;
export default en;
