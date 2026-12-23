/** "Yeni kullanıcı" penceresinin başlığını belirleyen sonuç alanları (src/app/actions/admin-users.ts › CreateMemberResult) */
export type MemberDialogOutcome = { invited: boolean; invitationSent: boolean; awaiting: boolean };

/**
 * "Yeni kullanıcı" penceresinin başlığı. Başlık gerçek sonucu söyler: e-posta gitmediyse "Davet gönderildi" yazmaz
 * (pencere içindeki uyarıyla çelişmez). awaiting: davet bekliyor, üyelik kabul edilince oluşur; değilse üye hemen eklendi.
 */
export function memberDialogTitle(result: MemberDialogOutcome | null): string {
  if (!result) return 'Yeni kullanıcı';
  if (!result.invited) return 'Kullanıcı eklendi';
  if (result.invitationSent) return 'Davet gönderildi';
  return result.awaiting ? 'Davet oluşturuldu, e-posta gönderilemedi' : 'Kullanıcı eklendi, e-posta gönderilemedi';
}
