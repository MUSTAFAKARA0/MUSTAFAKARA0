import type { Ceviri } from '@/i18n/cekirdek';
import type { IKI_ADIM_KURALI } from '@/i18n/tr/panel/dogrulama-kurali';

const en = {
  kaydedildi: 'Saved.',
  etiket: 'Require two-step verification for owners and admins',
  aciklama: 'When this is on, people with these roles cannot open the panel without setting up verification and entering the code when they sign in. The rule is also enforced in the database.',
  yalnizSahip: 'Only the office owner can change this setting.',
  once: 'First, {baglanti} on your own account so that you do not lock yourself out of the panel.',
  kurun: 'set up two-step verification',
} satisfies Ceviri<typeof IKI_ADIM_KURALI>;
export default en;
