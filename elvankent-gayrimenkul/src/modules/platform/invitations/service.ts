import 'server-only';
import { OFIS_ISLEM } from '@/i18n/tr/konsol/ofis-islem';
import { ActionError, assertNoDbError, panelHatasi } from '@/platform/actions';
import { panelT } from '@/platform/auth/panel-dili';
import type { SessionUser } from '@/platform/auth/session';
import type { Locale } from '@/i18n/cekirdek';
import { panelDiliAcik } from '@/i18n/panel-cerez';
import { kisiDili } from '@/modules/notifications/alici-dili';
import { isEmailConfigured, sendEmail } from '@/modules/notifications/email';
import { filterDemoRecipients } from '@/modules/notifications/demo-guard';
import { isDemoOrg } from '@/modules/notifications/demo-org';
import { buildInvitationEmail } from '@/modules/platform/invitations/email';
import { createServiceClient } from '@/lib/supabase/server';
import { createInvitationToken, invitationLink } from '@/modules/platform/invitations/token';
import { getTenant } from '@/platform/tenant/tenant';

/**
 * Sahip daveti — platform (KARAY süper admin) tarafı. Çağıran requireSuperAdmin() ile oturumu
 * doğrulamış olmalıdır; her veritabanı fonksiyonu ayrıca assert_super_admin uygular.
 * Organizasyon kimliği yalnızca hangi ofis için işlem yapıldığını seçer: davetin e-postası,
 * kullanıcısı ve rolü veritabanında sahip üyeliğinden / mevcut davetten okunur.
 */

export type InvitationStatus = 'pending' | 'expired' | 'accepted' | 'revoked';

export interface OwnerInvitation {
  id: string;
  email: string;
  status: InvitationStatus;
  expiresAt: string;
  lastSentAt: string | null;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  /** Hesap hâlâ etkinleştirilmemiş mi (false: sahip başka yoldan, ör. şifre sıfırlamayla etkinleştirmiş) */
  accountPending: boolean;
}

export async function getOwnerInvitation(session: SessionUser, orgId: string): Promise<OwnerInvitation | null> {
  const { data, error } = await session.supabase.rpc('platform_owner_invitation', { p_org: orgId });
  if (error) return null;
  const row = data?.[0];
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    status: row.status as InvitationStatus,
    expiresAt: row.expires_at,
    lastSentAt: row.last_sent_at,
    acceptedAt: row.accepted_at,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
    accountPending: row.account_pending,
  };
}

/**
 * E-postası gitmeyen gönderimden sonra önceki gönderimin zamanını siler. Yeniden gönderimde bağlantı yenilendiği için eski
 * zaman artık geçerli bir gönderimi anlatmaz; kalırsa konsol daveti "gönderildi" gösterir. Yalnız bu denemenin bekleyen
 * davetinde (bitiş zamanı aynıysa; her gönderim onu yeniler) yazılır; araya giren başarılı bir gönderimin işaretine dokunmaz.
 */
async function clearSentMark(invitationId: string, expiresAt: string): Promise<void> {
  const service = createServiceClient();
  if (!service) return;
  // Üretilen türler oturum rolünün yetkisini anlatır (güncelleme yok); bu yazım yalnız sunucu anahtarıyla yapılır
  const { error } = await service.from('organization_invitations').update({ last_sent_at: null } as never).eq('id', invitationId).eq('status', 'pending').eq('expires_at', expiresAt);
  if (error) console.warn('[invitation] clear sent mark failed', { invitation: invitationId, code: error.code });
}

/** Davetlinin hesabında kayıtlı dil; hesabını hiç açmamış kişide kayıt yoktur → Türkçe */
async function davetliDili(invitationId: string): Promise<Locale> {
  const service = panelDiliAcik() ? createServiceClient() : null;
  if (!service) return 'tr';
  const { data } = await service.from('organization_invitations').select('user_id').eq('id', invitationId).maybeSingle();
  return kisiDili(service, data?.user_id);
}

/**
 * Daveti (yeniden) gönderir. Her gönderim YENİ token üretir ve süreyi baştan başlatır; önceki
 * bağlantı veritabanında özeti değiştiği için hemen geçersiz olur. E-posta gönderilemezse davet
 * bekler durumda kalır (kabul durumu ile teslim ayrı) ve yönetici tekrar gönderebilir.
 */
export async function sendOwnerInvitation(session: SessionUser, orgId: string): Promise<{ email: string; expiresAt: string; warning?: string }> {
  const t = await panelT(OFIS_ISLEM);
  if (!isEmailConfigured()) {
    throw new ActionError(t('epostaAyari'), 'config');
  }
  const { data: org } = await session.supabase.from('organizations').select('slug, name').eq('id', orgId).maybeSingle();
  const tenant = org ? await getTenant(org.slug) : null;
  if (!org || !tenant) throw new ActionError(t('ofisAktifDegil'), 'not_found');

  const { token, hash } = createInvitationToken();
  const { data, error } = await session.supabase.rpc('platform_send_owner_invitation', { p_org: orgId, p_token_hash: hash });
  assertNoDbError(error);
  const row = data?.[0];
  if (!row) throw new ActionError(t('davetOlusmadi'));

  const message = buildInvitationEmail({ organizationName: org.name, link: invitationLink(tenant.panelBaseUrl, token), expiresAt: row.expires_at }, await davetliDili(row.invitation_id));
  // Aynı token için yeniden deneme çift e-posta göndermez; "tekrar gönder" yeni token → yeni anahtar
  // Demo ofis (org.demo) gerçek kişiye davet e-postası göndermez (yalnız ayrılmış test alan adları)
  const to = filterDemoRecipients(await isDemoOrg(orgId), [row.email]);
  if (to.length === 0) {
    // Demo ofis: gerçek adrese gönderim bilinçli olarak yapılmaz; davet bekler ve ekranda "gönderildi" görünmez
    console.info('[invitation] demo ofis: e-posta gönderilmedi', { invitation: row.invitation_id });
    await clearSentMark(row.invitation_id, row.expires_at);
    throw new ActionError(t('davetDemo'), 'email_failed');
  }
  const sent = await sendEmail({ ...message, to }, { idempotencyKey: `invitation/${row.invitation_id}/${hash.slice(0, 24)}` });
  if (!sent.ok) {
    // Ayrıntı yalnızca güvenli tanımlayıcılarla loglanır (token / bağlantı / e-posta yok)
    console.error('[invitation] email failed', { invitation: row.invitation_id, org: orgId, provider: sent.provider, error: sent.error });
    await clearSentMark(row.invitation_id, row.expires_at);
    throw new ActionError(t('davetGitmedi'), 'email_failed');
  }
  // E-posta sağlayıcısı kabul etti; "gönderildi" işareti yazılamazsa davet yine geçerlidir, yalnız ekranda uyarı gösterilir
  const marked = await session.supabase.rpc('platform_mark_invitation_sent', { p_invitation: row.invitation_id });
  if (marked.error) {
    console.warn('[invitation] mark sent failed', { invitation: row.invitation_id, org: orgId, code: marked.error.code });
    return { email: row.email, expiresAt: row.expires_at, warning: t('davetZamani') };
  }
  return { email: row.email, expiresAt: row.expires_at };
}

export async function revokeOwnerInvitation(session: SessionUser, orgId: string): Promise<void> {
  const t = await panelT(OFIS_ISLEM);
  const { error } = await session.supabase.rpc('platform_revoke_owner_invitation', { p_org: orgId });
  if (error?.code === 'P0002') throw new ActionError(t('davetYok'), 'not_found');
  assertNoDbError(error);
}

/** Açılıştan hemen sonra gönderilen ilk sahip daveti: sonuç (e-posta sağlayıcısı kabul etti, hata ya da gereksiz) */
export type InitialInvitation =
  | { status: 'sent'; email: string; expiresAt: string; sentAt: string; warning?: string }
  | { status: 'failed'; error: string }
  | { status: 'not_applicable' };

/**
 * PILOT · Yeni ofis açılınca sahip daveti KENDİLİĞİNDEN gönderilir (aynı güvenli davet: tek kullanımlık, süreli, özeti
 * saklanan token, ofise bağlı; e-postada şifre yok). Yalnız yeni açılan, henüz etkinleşmemiş hesap için ('invitation_pending');
 * kayıtlı (mevcut) hesaba davet açılmaz, şifresine / hesabına dokunulmaz. Gönderim başarısız olursa organizasyon KALIR,
 * davet bekler ve konsoldaki "Daveti tekrar gönder" aynı davet kaydını yeni tokenla kullanır (yinelenen davet satırı yok).
 * "sent" = e-posta sağlayıcısı tarafından kabul edildi (alıcının gelen kutusuna teslim garantisi değildir).
 */
export async function sendInitialOwnerInvitation(session: SessionUser, orgId: string, ownerAccount: 'invitation_pending' | 'existing_account'): Promise<InitialInvitation> {
  if (ownerAccount !== 'invitation_pending') return { status: 'not_applicable' };
  try {
    const sent = await sendOwnerInvitation(session, orgId);
    return { status: 'sent', email: sent.email, expiresAt: sent.expiresAt, sentAt: new Date().toISOString(), ...(sent.warning ? { warning: sent.warning } : {}) };
  } catch (e) {
    return { status: 'failed', error: e instanceof ActionError ? (await panelHatasi(e)).error : (await panelT(OFIS_ISLEM))('davetIlkGitmedi') };
  }
}
