import { trCevirici, type T } from '@/i18n/cekirdek';
import { UYE_FORMU } from '@/i18n/tr/panel/uye-formu';

/** "Yeni kullanıcı" penceresinin başlığını belirleyen sonuç alanları (src/app/actions/admin-users.ts › CreateMemberResult) */
export type MemberDialogOutcome = { invited: boolean; invitationSent: boolean; awaiting: boolean };

/**
 * "Yeni kullanıcı" penceresinin başlığı. Başlık gerçek sonucu söyler: e-posta gitmediyse "Davet gönderildi" yazmaz
 * (pencere içindeki uyarıyla çelişmez). awaiting: davet bekliyor, üyelik kabul edilince oluşur; değilse üye hemen eklendi.
 */
export function memberDialogTitle(result: MemberDialogOutcome | null, t: T<typeof UYE_FORMU.tr> = trCevirici(UYE_FORMU)): string {
  if (!result) return t('yeniKullanici');
  if (!result.invited) return t('sonuc.eklendi');
  if (result.invitationSent) return t('sonuc.davetGitti');
  return t(result.awaiting ? 'sonuc.davetGitmedi' : 'sonuc.eklendiGitmedi');
}
