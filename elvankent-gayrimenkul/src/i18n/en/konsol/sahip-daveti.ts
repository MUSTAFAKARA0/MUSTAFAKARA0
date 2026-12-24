import type { Ceviri } from '@/i18n/cekirdek';
import type { SAHIP_DAVETI } from '@/i18n/tr/konsol/sahip-daveti';

const en = {
  'durum.pending': 'Invitation pending',
  'durum.expired': 'Expired',
  'durum.accepted': 'Active',
  'durum.revoked': 'Cancelled',
  sahip: 'Owner',
  kabul: 'The invitation email was accepted by the email provider on {tarih}.',
  gecerli: 'The link is valid until {tarih}.',
  hazir: 'The invitation is ready to send.',
  baskaYol: 'The owner account was activated another way (for example a password reset); this invitation cannot be used and is not needed.',
  etkinlestirildi: 'The account was activated on {tarih}.',
  doldu: 'The link has expired; a new invitation makes earlier links invalid.',
  iptalEdildi: 'The invitation was cancelled and the old link no longer works. The account and office were not deleted.',
  kayitYok: 'There is no invitation record; the owner signs in with their existing account. If the account was never activated, you can send an invitation.',
  tekrarGonder: 'Resend invitation',
  gonder: 'Send invitation',
  yeniGonder: 'Send new invitation',
  yeni: 'New invitation',
  iptalBaslik: 'Cancel this invitation?',
  iptalVazgec: 'Keep invitation',
  iptalAciklama: 'The invitation link stops working immediately. The account and office are not deleted; you can send a new invitation later.',
  iptalEt: 'Cancel invitation',
  ilkGonderildi: 'Activation invitation sent to {eposta}: accepted by the email provider (this does not guarantee delivery to the inbox).',
  ilkGonderilemedi: 'The office was created but the invitation email could not be sent: {hata} The invitation is pending; you can resend it below.',
} satisfies Ceviri<typeof SAHIP_DAVETI>;
export default en;
