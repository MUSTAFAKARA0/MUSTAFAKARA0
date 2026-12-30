import 'server-only';
import { headers } from 'next/headers';
import { clientIp, UNKNOWN_CLIENT_IP } from '@/lib/client-ip';
import { getRequestFingerprint } from '@/lib/request';
import { createServiceClient, type DB } from '@/lib/supabase/server';
import { readOrThrow } from '@/lib/supabase/read';
import { ActionError } from '@/platform/actions';
import { ROLE_LABELS, type OrgRole } from '@/platform/auth/permissions';
import type { OrgContext } from '@/platform/auth/session';
import { isEmailConfigured, sendEmail } from '@/modules/notifications/email';
import { filterDemoRecipients } from '@/modules/notifications/demo-guard';
import { isDemoOrg } from '@/modules/notifications/demo-org';
import { buildMemberInviteEmail } from '@/modules/platform/invitations/email';
import { createInvitationToken, invitationLink } from '@/modules/platform/invitations/token';
import { getTenant } from '@/platform/tenant/tenant';

/**
 * Ekip daveti (G-4): üye ekleme her e-posta için AYNI işi yapar — bir davet açar ve e-posta gönderir. Hesap tablosuna
 * bakılmaz, hesap açılmaz, üyelik yazılmaz; üyelik davetli daveti kabul edince veritabanında (member_invite_accept) oluşur.
 *
 * Yetki: çağıran requirePermission('users.manage') ile oturumu doğrulamış olmalıdır. Veritabanı fonksiyonları (yalnız
 * sunucu anahtarıyla) işlemi yapanın yetkisini, sahip / yönetici kurallarını, koltuk sınırını, tek bekleyen davet
 * kuralını ve hız sınırını AYRICA uygular. Token yalnız e-postada bulunur; veritabanında SHA-256 özeti durur, loglanmaz.
 */

export type MemberInviteDelivery = { inviteId: string; email: string; expiresAt: string; sent: boolean };

const DB_ERRORS: Record<string, string> = {
  owner_required: 'Sahip (owner) rolüyle ilgili işlemleri yalnızca bir sahip yapabilir.',
  admin_peer_forbidden: 'Bir yöneticinin davetini yalnız daveti gönderen kişi ya da ofis sahibi yönetebilir.',
  forbidden: 'Bu işlem için yetkiniz yok.',
  not_found: 'Davet bulunamadı; kabul edilmiş, reddedilmiş ya da iptal edilmiş olabilir.',
  member_exists: 'Bu kişi zaten ekibinizde. Devre dışıysa listeden yeniden etkinleştirebilirsiniz.',
  invite_exists: 'Bu e-posta için bekleyen bir davet var. Bekleyen davetlerden yeniden gönderebilir ya da iptal edebilirsiniz.',
  plan_limit_users:
    'Planınızın kullanıcı limitine ulaşıldı (bekleyen davetler de koltuk ayırır). Planınızı yükseltin, bir daveti iptal edin ya da pasif bir kullanıcıyı çıkarın.',
  subscription_restricted: 'Aboneliğiniz kısıtlı modda: yeni kullanıcı davet edilemez. Aboneliği yenileyince haklar hemen geri gelir.',
  rate_limited: 'Davet gönderme sınırına ulaşıldı (ofis, alıcı ya da bağlantı başına). Lütfen daha sonra tekrar deneyin.',
  invalid_invite: 'Davet bilgileri geçersiz. Ad soyad ve e-postayı kontrol edin.',
};

type RpcError = { code?: string; message?: string } | null;

/** Davet altyapısı bu veritabanında yok (migration öncesi şema): PostgREST fonksiyonu bulamaz */
export const memberInviteInfraMissing = (error: RpcError) => error?.code === 'PGRST202';

function requireService(): DB {
  const service = createServiceClient();
  if (!service) throw new ActionError('Sunucu yapılandırması eksik: SUPABASE_SERVICE_ROLE_KEY tanımlı değil.', 'config');
  return service;
}

function fail(error: NonNullable<RpcError>, org: string): never {
  const known = Object.keys(DB_ERRORS).find((k) => error.message?.includes(k));
  if (known) throw new ActionError(DB_ERRORS[known], known);
  console.error('[member-invite] işlem başarısız', { org, code: error.code });
  throw new ActionError('Davet işlemi tamamlanamadı. Lütfen tekrar deneyin.');
}

/**
 * Eski şema uyumluluğu (hesabı hemen açan eski üye ekleme yolu) YALNIZ açıkça işaretlenmiş, yalıtılmış test ortamında
 * çalışır: CI'daki "eski şema" işi KARAY_LEGACY_SCHEMA_TEST=1 verir. Vercel'de (her ortam) ve bu işaret yokken eski yol
 * hiçbir koşulda kullanılmaz.
 */
export function legacyMemberAddAllowed(): boolean {
  return process.env.KARAY_LEGACY_SCHEMA_TEST === '1' && !process.env.VERCEL && !process.env.VERCEL_ENV;
}

/**
 * Üye ekleme hangi yoldan yapılır. Davet altyapısı doğrulanırsa "invite". Doğrulanamazsa (fonksiyon bulunamadı, şema
 * önbelleği bayat, veritabanına ulaşılamadı…) işlem KAPALI başarısız olur: hesap aranmaz, hesap açılmaz, üyelik yazılmaz.
 * Tek istisna: yalıtılmış eski şema test ortamı (legacyMemberAddAllowed) ve yalnız "fonksiyon yok" yanıtı.
 */
export async function memberAddMode(): Promise<'invite' | 'legacy'> {
  const { error } = await requireService().rpc('member_invite_lookup', { p_token_hash: '0'.repeat(64) });
  if (!error) return 'invite';
  if (memberInviteInfraMissing(error) && legacyMemberAddAllowed()) return 'legacy';
  console.error('[member-invite] davet altyapısı doğrulanamadı; üye ekleme reddedildi', { code: error.code });
  throw new ActionError(
    'Ekip daveti altyapısı şu anda doğrulanamıyor; işlem yapılmadı. Birazdan tekrar deneyin, sürerse KARAYS destek ile iletişime geçin.',
    'invite_unavailable',
  );
}

/**
 * Gönderim sınırı için işlemi yapanın IP özeti. İstemci adresi bilinmiyorsa (ortak yardımcı UNKNOWN döndürür: vekil
 * sunucu başlığı yok ya da geçerli IP değil) null döner: tüm bilinmeyen istekler tek kovaya düşüp birbirini
 * engellemesin; ofis ve alıcı sınırları yine uygulanır. IP okuma önceliği tek yerde: src/lib/client-ip.ts (S-10).
 */
async function senderIpHash(): Promise<string | null> {
  if (clientIp(await headers()) === UNKNOWN_CLIENT_IP) return null;
  return (await getRequestFingerprint()).ipHash;
}

/** E-postayı gönderir; "gönderildi" durumu yalnız sağlayıcı kabul ettikten sonra yazılır */
async function deliver(
  ctx: OrgContext,
  service: DB,
  row: { invite_id: string; invite_email: string; invite_expires_at: string },
  role: OrgRole,
  token: string,
  hash: string,
): Promise<MemberInviteDelivery> {
  const base = { inviteId: row.invite_id, email: row.invite_email, expiresAt: row.invite_expires_at };
  const tenant = await getTenant(ctx.org.slug);
  if (!tenant) throw new ActionError('Ofis bulunamadı veya aktif değil.', 'not_found');
  const message = buildMemberInviteEmail({
    organizationName: ctx.org.name,
    roleLabel: ROLE_LABELS[role],
    link: invitationLink(tenant.panelBaseUrl, token),
    expiresAt: row.invite_expires_at,
  });
  // Demo ofis gerçek kişiye e-posta göndermez (yalnız ayrılmış test alan adları); davet panelde bekler
  const to = filterDemoRecipients(await isDemoOrg(ctx.org.id), [row.invite_email]);
  if (to.length === 0) {
    console.info('[member-invite] demo ofis: e-posta gönderilmedi', { invite: row.invite_id });
    return { ...base, sent: false };
  }
  const sent = await sendEmail({ ...message, to }, { idempotencyKey: `member-invite/${row.invite_id}/${hash.slice(0, 24)}` });
  if (!sent.ok) {
    console.error('[member-invite] e-posta gönderilemedi', { invite: row.invite_id, org: ctx.org.id, provider: sent.provider, error: sent.error });
    return { ...base, sent: false };
  }
  await service.rpc('org_member_invite_mark_sent', { p_invite: row.invite_id });
  return { ...base, sent: true };
}

function requireEmail() {
  if (!isEmailConfigured())
    throw new ActionError('E-posta gönderimi yapılandırılmadığı için davet gönderilemiyor. KARAYS destek ile iletişime geçin.', 'config');
}

export async function createMemberInvite(ctx: OrgContext, input: { email: string; fullName: string; role: OrgRole }): Promise<MemberInviteDelivery> {
  requireEmail();
  const service = requireService();
  const { token, hash } = createInvitationToken();
  const { data, error } = await service.rpc('org_member_invite_create', {
    p_actor: ctx.user.id,
    p_org: ctx.org.id,
    p_email: input.email,
    p_full_name: input.fullName,
    p_role: input.role,
    p_token_hash: hash,
    // Gönderim sınırı (IP başına) veritabanında uygulanır
    p_ip_hash: await senderIpHash(),
  });
  if (error) fail(error, ctx.org.id);
  const row = data?.[0];
  if (!row) throw new ActionError('Davet oluşturulamadı. Lütfen tekrar deneyin.');
  return deliver(ctx, service, row, input.role, token, hash);
}

/** Yeni bağlantı üretir (önceki geçersiz olur) ve e-postayı yeniden gönderir */
export async function resendMemberInvite(ctx: OrgContext, inviteId: string): Promise<MemberInviteDelivery> {
  requireEmail();
  const service = requireService();
  const { data: current } = await readOrThrow(
    'Ekip davetleri',
    ctx.supabase
      .from('organization_member_invites')
      .select('role')
      .eq('id', inviteId)
      .eq('organization_id', ctx.org.id)
      .maybeSingle(),
    { pendingSchema: true },
  );
  if (!current) throw new ActionError(DB_ERRORS.not_found, 'not_found');
  const { token, hash } = createInvitationToken();
  const { data, error } = await service.rpc('org_member_invite_resend', {
    p_actor: ctx.user.id,
    p_org: ctx.org.id,
    p_invite: inviteId,
    p_token_hash: hash,
    p_ip_hash: await senderIpHash(),
  });
  if (error) fail(error, ctx.org.id);
  const row = data?.[0];
  if (!row) throw new ActionError('Davet yeniden gönderilemedi. Lütfen tekrar deneyin.');
  return deliver(ctx, service, row, current.role, token, hash);
}

export async function revokeMemberInvite(ctx: OrgContext, inviteId: string): Promise<void> {
  const { error } = await requireService().rpc('org_member_invite_revoke', { p_actor: ctx.user.id, p_org: ctx.org.id, p_invite: inviteId });
  if (error) fail(error, ctx.org.id);
}

export type PendingMemberInvite = {
  id: string;
  email: string;
  fullName: string;
  role: OrgRole;
  expiresAt: string;
  sent: boolean;
  invitedBy: string | null;
  expired: boolean;
};

/** Bekleyen ekip davetleri (RLS: users.manage). Tablo yoksa (migration öncesi şema) boş liste. */
export async function listPendingMemberInvites(ctx: OrgContext): Promise<PendingMemberInvite[]> {
  const { data } = await readOrThrow(
    'Ekip davetleri',
    ctx.supabase
      .from('organization_member_invites')
      .select('id, email, full_name, role, expires_at, last_sent_at, invited_by')
      .eq('organization_id', ctx.org.id)
      .eq('status', 'pending')
      .order('created_at', { ascending: true }),
    { pendingSchema: true },
  );
  const now = Date.now();
  return (data ?? []).map((i) => ({
    id: i.id,
    email: i.email,
    fullName: i.full_name,
    role: i.role,
    expiresAt: i.expires_at,
    sent: Boolean(i.last_sent_at),
    invitedBy: i.invited_by,
    expired: Date.parse(i.expires_at) <= now,
  }));
}
