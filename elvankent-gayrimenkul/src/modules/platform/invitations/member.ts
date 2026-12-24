import 'server-only';
import { createServiceClient } from '@/lib/supabase/server';
import { iletiHaritasi } from '@/i18n/cekirdek';
import { EKIP_ISLEM } from '@/i18n/tr/panel/ekip-islem';
import { ActionError, type Ileti } from '@/platform/actions';
import type { OrgContext } from '@/platform/auth/session';
import { kisiDili } from '@/modules/notifications/alici-dili';
import { isEmailConfigured, sendEmail } from '@/modules/notifications/email';
import { filterDemoRecipients } from '@/modules/notifications/demo-guard';
import { isDemoOrg } from '@/modules/notifications/demo-org';
import { buildInvitationEmail } from '@/modules/platform/invitations/email';
import { createInvitationToken, invitationLink } from '@/modules/platform/invitations/token';
import { getTenant } from '@/platform/tenant/tenant';

/**
 * Ekip üyesi daveti (FAZ 1) — geçici şifre yerine. Sahip davetiyle (P0.4) AYNI token, e-posta,
 * aktivasyon ekranı ve kabul fonksiyonları kullanılır; yalnızca gönderen taraf farklıdır.
 *
 * Yetki: çağıran requirePermission('users.manage') ile oturumu doğrulamış olmalıdır. Veritabanı
 * fonksiyonu (org_send_member_invitation, yalnızca sunucu anahtarıyla) işlemi yapanın ofisteki
 * yetkisini, hedefin aktif üye ve etkinleştirilmemiş hesap olmasını, sahip kuralını ve hız sınırını
 * AYRICA doğrular. Organizasyon ve işlemi yapan oturumdan gelir; istemciden yalnızca kullanıcı kimliği.
 */
export function memberInvitationsAvailable(): boolean {
  return isEmailConfigured();
}

export type MemberInvitationResult = { email: string; expiresAt: string; sent: true } | { email: string; expiresAt: string; sent: false };

const DB_ERRORS: Record<string, Ileti> = iletiHaritasi(EKIP_ISLEM, 'uyeDavet');

export async function sendMemberInvitation(ctx: OrgContext, userId: string): Promise<MemberInvitationResult> {
  if (!isEmailConfigured()) throw new ActionError((_, cevir) => cevir(EKIP_ISLEM)('davetEpostaYok'), 'config');
  const service = createServiceClient();
  if (!service) throw new ActionError((_, cevir) => cevir(EKIP_ISLEM)('anahtarYok'), 'config');
  const tenant = await getTenant(ctx.org.slug);
  if (!tenant) throw new ActionError((_, cevir) => cevir(EKIP_ISLEM)('ofisYok'), 'not_found');

  const { token, hash } = createInvitationToken();
  const { data, error } = await service.rpc('org_send_member_invitation', { p_actor: ctx.user.id, p_org: ctx.org.id, p_user: userId, p_token_hash: hash });
  if (error) {
    const known = Object.keys(DB_ERRORS).find((k) => error.message?.includes(k));
    if (known) throw new ActionError(DB_ERRORS[known], known);
    console.error('[invitation] member invite failed', { org: ctx.org.id, code: error.code });
    throw new ActionError((_, cevir) => cevir(EKIP_ISLEM)('davetOlusmadi'));
  }
  const row = data?.[0];
  if (!row) throw new ActionError((_, cevir) => cevir(EKIP_ISLEM)('davetOlusmadi'));

  const message = buildInvitationEmail({ organizationName: ctx.org.name, link: invitationLink(tenant.panelBaseUrl, token), expiresAt: row.expires_at }, await kisiDili(service, userId));
  // Demo ofis (org.demo) gerçek kişiye davet e-postası göndermez (yalnız ayrılmış test alan adları)
  const to = filterDemoRecipients(await isDemoOrg(ctx.org.id), [row.email]);
  if (to.length === 0) {
    // Demo ofis: gerçek adrese gönderim bilinçli olarak yapılmadı (hata değil); davet panelde bekler
    console.info('[invitation] demo ofis: e-posta gönderilmedi', { invitation: row.invitation_id });
    return { email: row.email, expiresAt: row.expires_at, sent: false };
  }
  const sent = await sendEmail({ ...message, to }, { idempotencyKey: `invitation/${row.invitation_id}/${hash.slice(0, 24)}` });
  if (!sent.ok) {
    console.error('[invitation] member email failed', { invitation: row.invitation_id, org: ctx.org.id, provider: sent.provider, error: sent.error });
    return { email: row.email, expiresAt: row.expires_at, sent: false };
  }
  // Teslim edildi: "gönderildi" durumu yalnızca e-posta sağlayıcısı kabul ettikten sonra
  await service.rpc('org_mark_member_invitation_sent', { p_invitation: row.invitation_id });
  return { email: row.email, expiresAt: row.expires_at, sent: true };
}
