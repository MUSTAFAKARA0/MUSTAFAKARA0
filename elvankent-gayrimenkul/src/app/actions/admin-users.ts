'use server';

import { createHash, randomBytes, randomInt } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { isUuid } from '@/lib/utils';
import { createServiceClient, type DB } from '@/lib/supabase/server';
import { ActionError, assertNoDbError, ForbiddenError, NotFoundError, runAction, type ActionResult } from '@/platform/actions';
import { logSecurityEvent, logSecurityEventStrict } from '@/platform/audit';
import { accountLinkSuffix } from '@/platform/auth/account-link';
import { ROLES, type OrgRole } from '@/platform/auth/permissions';
import { requirePermission, type OrgContext } from '@/platform/auth/session';
import { memberInvitationsAvailable, sendMemberInvitation } from '@/modules/platform/invitations/member';
import { createMemberInvite, memberAddMode, resendMemberInvite, revokeMemberInvite } from '@/modules/platform/invitations/member-invite';
import { memberPlanPrecheck, PLAN_PRECHECK_MESSAGE } from '@/modules/platform/plan-precheck';
import { isEmailConfigured } from '@/modules/notifications/email';
import { sendPasswordResetEmail } from '@/modules/notifications/auth-emails';
import { filterDemoRecipients } from '@/modules/notifications/demo-guard';
import { isDemoOrg } from '@/modules/notifications/demo-org';
import { trustedRequestOrigin } from '@/platform/tenant/tenant';
import {
  historyMarksPrivileged,
  MEMBER_ROLE_AUDIT_ACTIONS,
  memberResetAuditAction,
  memberResetAuditMetadata,
  memberResetDenial,
  performMemberReset,
  RESET_DENIAL_MESSAGE,
  type ResetKind,
} from '@/modules/platform/member-reset';

/**
 * Ekip yönetimi. Üyelik satırları oturum istemcisiyle (RLS: users.manage)
 * yazılır; organization_members_guard tetikleyicisi sahip (owner) kurallarını,
 * son sahip korumasını, kişinin kendi üyeliğini değiştirememesini ve plan
 * kullanıcı limitini VERİTABANINDA uygular. Yalnızca Auth hesabı oluşturma ve
 * şifre belirleme sunucuda service_role ile yapılır (anahtar tarayıcıya gitmez).
 * Şifreler hiçbir koşulda loglanmaz.
 *
 * Yeni kullanıcı (G-4): üye ekleme her e-posta için aynı işi yapar — bir EKİP DAVETİ açar. Hesap aranmaz, hesap
 * açılmaz, üyelik yazılmaz; üyelik davetli daveti kabul edince oluşur (bkz. modules/platform/invitations/member-invite).
 * Yanıt, e-postanın KARAYS'ta hesabı olup olmamasına göre DEĞİŞMEZ.
 *
 * Eski yol (createMemberLegacy) hesabı hemen açar ve üyeliği o anda yazar. YALNIZ yalıtılmış "eski şema" test
 * ortamında (KARAY_LEGACY_SCHEMA_TEST=1, Vercel dışı) ve davet fonksiyonu gerçekten yokken çalışır. Başka her durumda
 * (canlı dahil) davet altyapısı doğrulanamazsa üye ekleme kapalı başarısız olur.
 */

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

/** Okunması kolay, güçlü geçici şifre (ör. "Kp7m-X9qa-3TtR-w8Zc") */
function temporaryPassword(): string {
  for (;;) {
    const groups = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''));
    const value = groups.join('-');
    if (/\d/.test(value) && /[a-z]/.test(value) && /[A-Z]/.test(value)) return value;
  }
}

/**
 * Sıfırlamada atanan şifre (G-SEC-11): kimseye gösterilmez, dönülmez, loglanmaz. Yalnız eski şifreyi ve oturumları geçersiz
 * kılmak içindir; kişi kendi şifresini e-postadaki bağlantıyla belirler. 32 bayt rastgelelik + her karakter sınıfı.
 */
function unknownPassword(): string {
  return `${randomBytes(32).toString('base64url')}-aA1`;
}

/** Sıfırlama bağlantısının gideceği adres: hedefin Auth hesabındaki e-posta (yalnız okuma; okunamazsa işlem yapılmaz) */
async function targetEmailFor(service: DB, userId: string): Promise<string> {
  const { data, error } = await service.auth.admin.getUserById(userId);
  const email = data?.user?.email?.trim().toLowerCase() ?? '';
  if (error || !email) throw new ActionError('Kullanıcının e-posta adresi okunamadı. Hiçbir değişiklik yapılmadı; lütfen tekrar deneyin.');
  return email;
}

function requireService(): DB {
  const service = createServiceClient();
  if (!service) throw new ActionError('Sunucu yapılandırması eksik: SUPABASE_SERVICE_ROLE_KEY tanımlı değil.', 'config');
  return service;
}

async function findUserIdByEmail(service: DB, email: string): Promise<string | null> {
  for (let page = 1; page <= 25; page++) {
    const { data, error } = await service.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new ActionError('Kullanıcı hesabı kontrol edilemedi. Lütfen tekrar deneyin.');
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit) return hit.id;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function loadMember(ctx: OrgContext, userId: string) {
  if (!isUuid(userId)) throw new NotFoundError('Kullanıcı bulunamadı.');
  const { data, error } = await ctx.supabase
    .from('organization_members')
    .select('user_id, role, status')
    .eq('organization_id', ctx.org.id)
    .eq('user_id', userId)
    .maybeSingle();
  assertNoDbError(error);
  if (!data) throw new NotFoundError('Kullanıcı bu ekipte bulunamadı.');
  return data;
}

function assertNotSelf(ctx: OrgContext, userId: string) {
  if (userId === ctx.user.id) throw new ActionError('Kendi rolünüzü, durumunuzu veya üyeliğinizi değiştiremezsiniz.', 'cannot_modify_self');
}

function assertOwnerRules(ctx: OrgContext, ...roles: OrgRole[]) {
  if (roles.includes('owner') && ctx.role !== 'owner') throw new ForbiddenError('Sahip (owner) rolüyle ilgili işlemleri yalnızca bir sahip yapabilir.');
}

/** Yönetici başka bir yöneticinin rolünü, durumunu ya da üyeliğini değiştiremez; bu yalnız sahibindir (veritabanı kuralı: organization_members_admin_guard). */
function assertPeerAdminRules(ctx: OrgContext, targetRole: OrgRole) {
  if (targetRole === 'admin' && ctx.role === 'admin') throw new ForbiddenError('Bir yöneticinin rolünü, durumunu ya da üyeliğini yalnız ofis sahibi değiştirebilir.');
}

const refresh = () => revalidatePath('/admin/kullanicilar');

// -----------------------------------------------------------------------------
// Yeni kullanıcı
// -----------------------------------------------------------------------------
const memberSchema = z.object({
  full_name: z
    .string()
    .max(200)
    .transform((v) => v.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim())
    .pipe(z.string().min(2, { error: 'Ad soyad en az 2 karakter olmalıdır.' }).max(100, { error: 'Ad soyad en fazla 100 karakter olabilir.' })),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(160, { error: 'E-posta çok uzun.' })
    .pipe(z.email({ error: 'Geçerli bir e-posta adresi girin.' })),
  role: z.enum(ROLES as [OrgRole, ...OrgRole[]], { error: 'Rol seçin.' }),
});

export type MemberInput = z.input<typeof memberSchema>;

export type CreateMemberResult = {
  temporaryPassword: string | null;
  existing: boolean;
  email: string;
  /** Şifresiz hesap + davet yolu kullanıldı */
  invited: boolean;
  /** Davet e-postası sağlayıcıya teslim edildi (false: listeden "Daveti tekrar gönder") */
  invitationSent: boolean;
  /** Ekip daveti: üyelik henüz yok, davetli kabul edince oluşur */
  awaitingAcceptance: boolean;
};

export async function createMember(raw: MemberInput): Promise<ActionResult<CreateMemberResult>> {
  return runAction(async () => {
    const ctx = await requirePermission('users.manage');
    const input = memberSchema.parse(raw);
    assertOwnerRules(ctx, input.role);
    // Davet altyapısı doğrulanamazsa memberAddMode hata fırlatır (kapalı başarısızlık); eski yol yalnız yalıtılmış test ortamında
    if ((await memberAddMode()) === 'invite') {
      const res = await createMemberInvite(ctx, { email: input.email, fullName: input.full_name, role: input.role });
      refresh();
      return { temporaryPassword: null, existing: false, email: res.email, invited: true, invitationSent: res.sent, awaitingAcceptance: true };
    }
    return createMemberLegacy(ctx, input);
  });
}

/** Bekleyen ekip davetini yeniden gönderir: yeni bağlantı üretilir, önceki geçersiz olur */
export async function resendPendingInvite(inviteId: string): Promise<ActionResult<{ email: string; sent: boolean }>> {
  return runAction(async () => {
    const ctx = await requirePermission('users.manage');
    if (!isUuid(inviteId)) throw new NotFoundError('Davet bulunamadı.');
    const res = await resendMemberInvite(ctx, inviteId);
    refresh();
    if (!res.sent) throw new ActionError('Davet e-postası gönderilemedi. Birazdan tekrar deneyin.', 'email_failed');
    return { email: res.email, sent: res.sent };
  });
}

/** Bekleyen ekip davetini iptal eder: bağlantı hemen geçersiz olur, ayrılan koltuk boşalır */
export async function revokePendingInvite(inviteId: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const ctx = await requirePermission('users.manage');
    if (!isUuid(inviteId)) throw new NotFoundError('Davet bulunamadı.');
    await revokeMemberInvite(ctx, inviteId);
    refresh();
    return null;
  });
}

/** Yalıtılmış eski şema test ortamı: hesabı hemen açar, üyeliği o anda yazar (bkz. memberAddMode) */
async function createMemberLegacy(ctx: OrgContext, input: z.output<typeof memberSchema>): Promise<CreateMemberResult> {
  {
    const service = requireService();

    // Plan limiti ve abonelik kısıtı (veritabanı da uygular; burada hesap boşuna oluşturulmasın diye önceden bakılır).
    // S-14: okunamazsa kontrol atlanmaz, işlem reddedilir (kurallar: src/modules/platform/plan-precheck.ts)
    const usage = await ctx.supabase.rpc('org_usage', { p_org: ctx.org.id });
    const entitlement = await ctx.supabase.rpc('org_entitlement', { p_org: ctx.org.id });
    const denial = memberPlanPrecheck(usage, entitlement);
    if (denial) throw new ActionError(PLAN_PRECHECK_MESSAGE[denial], denial);

    let userId: string;
    let existing = false;
    const invite = memberInvitationsAvailable();
    const password = invite ? null : temporaryPassword();
    const { data: created, error: createError } = await service.auth.admin.createUser(
      invite
        ? // Şifre verilmez (Auth kimsenin bilmediği rastgele özet yazar), e-posta doğrulanmamış: davetle etkinleşir
          { email: input.email, email_confirm: false, user_metadata: { full_name: input.full_name } }
        : { email: input.email, password: password!, email_confirm: true, user_metadata: { full_name: input.full_name } },
    );
    if (createError || !created?.user) {
      const exists = createError?.code === 'email_exists' || /already (been )?registered|already exists/i.test(createError?.message ?? '');
      if (!exists) {
        console.warn('[users] create failed', createError?.code);
        throw new ActionError('Kullanıcı hesabı oluşturulamadı. Lütfen tekrar deneyin.');
      }
      const found = await findUserIdByEmail(service, input.email);
      if (!found) throw new ActionError('Bu e-posta adresiyle kayıtlı hesap bulunamadı. Lütfen tekrar deneyin.');
      // P0-3: başka bir ofise bağlı ya da KARAYS platform hesabı onayı olmadan bu ofise eklenemez (izinsiz üyelik).
      // Yalnız hiçbir ofise bağlı olmayan hesap (ör. bu ofisten çıkarılıp yeniden eklenen kişi) bağlanır.
      const [{ count: otherOrgs, error: orgsError }, { data: profile, error: profileError }] = await Promise.all([
        service.from('organization_members').select('user_id', { count: 'exact', head: true }).eq('user_id', found).neq('organization_id', ctx.org.id),
        service.from('profiles').select('is_super_admin').eq('id', found).maybeSingle(),
      ]);
      if (orgsError || profileError) throw new ActionError('Kullanıcı hesabı kontrol edilemedi. Lütfen tekrar deneyin.');
      if ((otherOrgs ?? 0) > 0 || profile?.is_super_admin) {
        throw new ActionError(
          'Bu e-posta adresi ekibinize eklenemiyor. Kişi başka bir ofiste de çalışıyorsa KARAYS destek ile iletişime geçin.',
          'account_unavailable',
        );
      }
      userId = found;
      existing = true;
    } else {
      userId = created.user.id;
      await service.from('profiles').update({ full_name: input.full_name, password_change_required: !invite }).eq('id', userId);
    }

    const { data: current, error: currentError } = await ctx.supabase.from('organization_members').select('status').eq('organization_id', ctx.org.id).eq('user_id', userId).maybeSingle();
    if (currentError) {
      // Yeni açılan hesap üyeliksiz kalmasın
      if (!existing) await service.auth.admin.deleteUser(userId);
      assertNoDbError(currentError);
    }
    if (current) {
      throw new ActionError(
        current.status === 'disabled' ? 'Bu kişi ekibinizde devre dışı durumda. Listeden yeniden etkinleştirebilirsiniz.' : 'Bu kişi zaten ekibinizde.',
        'member_exists',
      );
    }

    const { error: memberError } = await ctx.supabase
      .from('organization_members')
      .insert({ organization_id: ctx.org.id, user_id: userId, role: input.role, status: 'active', created_by: ctx.user.id });
    if (memberError) {
      // Yeni açılan hesap üyeliksiz kalmasın
      if (!existing) await service.auth.admin.deleteUser(userId);
      assertNoDbError(memberError);
    }

    if (!existing) {
      await logSecurityEvent({
        orgId: ctx.org.id,
        action: 'user.created',
        actorId: ctx.user.id,
        targetType: 'user',
        targetId: userId,
        targetLabel: input.full_name,
        metadata: { role: input.role, activation: invite ? 'invitation' : 'temporary_password' },
      });
    }
    // Davet: üyelik açıldıktan sonra (veritabanı hedefin aktif üye olmasını şart koşar). E-posta
    // gönderilemezse üyelik kalır; davet listeden tekrar gönderilir.
    let invitationSent = false;
    if (invite && !existing) {
      invitationSent = (await sendMemberInvitation(ctx, userId)).sent;
    }
    refresh();
    return { temporaryPassword: existing ? null : password, existing, email: input.email, invited: invite && !existing, invitationSent, awaitingAcceptance: false };
  }
}

/** Hesabını henüz etkinleştirmemiş üyeye daveti (yeniden) gönderir; önceki bağlantı geçersiz olur */
export async function resendMemberInvitation(userId: string): Promise<ActionResult<{ email: string; expiresAt: string }>> {
  return runAction(async () => {
    const ctx = await requirePermission('users.manage');
    assertNotSelf(ctx, userId);
    const member = await loadMember(ctx, userId);
    assertOwnerRules(ctx, member.role);
    // Yönetici başka bir yöneticinin davetini yeniden gönderemez (bağlantı yenilenir, eskisi geçersiz olur): yalnız sahip
    assertPeerAdminRules(ctx, member.role);
    const res = await sendMemberInvitation(ctx, userId);
    refresh();
    if (!res.sent) throw new ActionError('Davet e-postası gönderilemedi. Birazdan tekrar deneyin.', 'email_failed');
    return { email: res.email, expiresAt: res.expiresAt };
  }, 'Davet e-postası gönderildi. Önceki davet bağlantıları artık geçersiz.');
}

// -----------------------------------------------------------------------------
// Rol, durum, çıkarma
// -----------------------------------------------------------------------------
export async function updateMemberRole(userId: string, role: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const ctx = await requirePermission('users.manage');
    const next = z.enum(ROLES as [OrgRole, ...OrgRole[]], { error: 'Geçersiz rol.' }).parse(role);
    assertNotSelf(ctx, userId);
    const member = await loadMember(ctx, userId);
    assertOwnerRules(ctx, member.role, next);
    assertPeerAdminRules(ctx, member.role);
    if (member.role === next) return null;
    const { error } = await ctx.supabase.from('organization_members').update({ role: next }).eq('organization_id', ctx.org.id).eq('user_id', userId);
    assertNoDbError(error);
    refresh();
    return null;
  }, 'Rol güncellendi.');
}

export async function setMemberStatus(userId: string, status: 'active' | 'disabled'): Promise<ActionResult<null>> {
  return runAction(
    async () => {
      const ctx = await requirePermission('users.manage');
      const next = z.enum(['active', 'disabled']).parse(status);
      assertNotSelf(ctx, userId);
      const member = await loadMember(ctx, userId);
      assertOwnerRules(ctx, member.role);
      assertPeerAdminRules(ctx, member.role);
      const { error } = await ctx.supabase.from('organization_members').update({ status: next }).eq('organization_id', ctx.org.id).eq('user_id', userId);
      assertNoDbError(error);
      refresh();
      return null;
    },
    status === 'disabled' ? 'Kullanıcı devre dışı bırakıldı; panele erişemez.' : 'Kullanıcı yeniden etkinleştirildi.',
  );
}

/** Ekipten çıkarır. Hesap silinmez (başka bir ofiste üyeliği olabilir). */
export async function removeMember(userId: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const ctx = await requirePermission('users.manage');
    assertNotSelf(ctx, userId);
    const member = await loadMember(ctx, userId);
    assertOwnerRules(ctx, member.role);
    assertPeerAdminRules(ctx, member.role);
    const { error } = await ctx.supabase.from('organization_members').delete().eq('organization_id', ctx.org.id).eq('user_id', userId);
    assertNoDbError(error);
    refresh();
    return null;
  }, 'Kullanıcı ekipten çıkarıldı.');
}

const RESET_LINK_SENT: Record<ResetKind, string> = {
  password: 'Şifre belirleme bağlantısı kişinin e-posta adresine gönderildi; açık oturumları kapatıldı.',
  mfa: 'İki adımlı doğrulama sıfırlandı; şifre belirleme bağlantısı kişinin e-posta adresine gönderildi.',
};

/**
 * Şifre ve iki adımlı doğrulama sıfırlamanın ortak yolu (kural ve adımlar: src/modules/platform/member-reset.ts).
 *
 * G-SEC-11: yönetici şifre GÖRMEZ. Şifre kimsenin bilmediği rastgele değere çevrilir (oturumlar kapanır) ve kişinin kendi
 * e-posta adresine tek kullanımlık şifre belirleme bağlantısı gider (şifre sıfırlama ile aynı yol: generateLink + KARAY
 * e-posta sağlayıcısı). E-posta gönderimi yapılandırılmamışsa ya da kişinin adresine gönderim yapılamıyorsa işlem HİÇBİR
 * değişiklik yapmadan açık bir hatayla reddedilir; geçici şifreye geri dönülmez.
 *
 * Sıra: (1) users.manage yetkisi, (2) kişi kendine uygulayamaz, (3) hedef BU ofisin üyesi olmalı, (4) hedef yönetici ya da
 * sahipse — ya da bu ofiste daha önce öyle olduysa — işlemi yalnız sahip, yalnız doğrulama koduyla açılmış (AAL2) oturumla
 * yapabilir, (5) başka ofise de üye olan kullanıcılar ve platform yöneticileri bu yoldan sıfırlanamaz, (6) işlem.
 * Service-role istemcisi (3)'ten sonra yalnız OKUMA için (rol geçmişi), (4)'ten sonra yazma için kullanılır. Her sonuç (başarı, ret, yarım kalan işlem) denetim kaydına işlemi yapan ve hedef AYRI alanlarda, rolleriyle
 * yazılır; şifre ve bağlantı hiçbir kayda, günlüğe, dönüş değerine ya da hata iletisine girmez.
 */
type ResetAction = ResetKind | 'link';

/**
 * Sıfırlama ve bağlantıyı yeniden gönderme için ORTAK yetki ve ön koşul yolu (G-SEC-11 M-3: yeniden gönderim de aynı kuralları
 * baştan geçer). Hiçbir yazma yapmaz (ret kaydı dışında); bağlantı gönderilemeyecekse burada durur.
 */
async function authorizeMemberReset(kind: ResetAction, userId: string) {
  const ctx = await requirePermission('users.manage');
  assertNotSelf(ctx, userId);
  const member = await loadMember(ctx, userId);
  const service = requireService();
  // Rol geçmişi: hedef daha önce yönetici / sahip olduysa (rolü düşürülmüş ya da çıkarılıp yeniden eklenmiş olsa da) ayrıcalıklı
  // sayılır. Kaynak, üyelik tetikleyicisinin yazdığı denetim kaydıdır; okunamazsa işlem yapılmaz. Ofis süzgeci bilerek yoktur:
  // üyelik satırı başka ofise taşınıp rolü orada düşürülmüşse kayıt o ofise yazılır.
  const history = await service
    .from('audit_logs')
    .select('action, metadata', { count: 'exact' })
    .eq('target_type', 'user')
    .eq('target_id', userId)
    .in('action', [...MEMBER_ROLE_AUDIT_ACTIONS])
    .order('created_at', { ascending: true })
    .limit(1000);
  if (history.error || !history.data) throw new ActionError('Kullanıcı bilgileri doğrulanamadı. Lütfen tekrar deneyin.');
  // Eksik okunan (toplamdan az satır), hiç "eklendi" kaydı olmayan ya da yönetici / sahip rolü gösteren geçmiş: ayrıcalıklı
  const targetWasPrivileged = historyMarksPrivileged(history.data, history.count);
  const roles = { actorRole: ctx.role, targetRole: member.role, actorAal: ctx.mfa.aal, targetWasPrivileged };
  const denial = memberResetDenial(roles);
  if (denial) {
    await logSecurityEvent({
      orgId: ctx.org.id,
      action: 'user.reset_denied',
      actorId: ctx.user.id,
      targetType: 'user',
      targetId: userId,
      metadata: {
        kind,
        reason: denial,
        actor_role: roles.actorRole,
        target_role: roles.targetRole,
        target_was_privileged: targetWasPrivileged,
        actor_aal: roles.actorAal,
      },
    });
    throw new ForbiddenError(RESET_DENIAL_MESSAGE[denial]);
  }
  const [{ count: otherOrgs, error: orgsError }, { data: profile, error: profileError }] = await Promise.all([
    service.from('organization_members').select('user_id', { count: 'exact', head: true }).eq('user_id', userId).neq('organization_id', ctx.org.id),
    service.from('profiles').select('is_super_admin').eq('id', userId).maybeSingle(),
  ]);
  // Denetim okunamadıysa işlem yapılmaz (kapalı varsayılan): sayı ya da profil bilinmeden sıfırlama olmaz
  if (orgsError || profileError || otherOrgs === null || !profile) throw new ActionError('Kullanıcı bilgileri doğrulanamadı. Lütfen tekrar deneyin.');
  if (otherOrgs > 0 || profile.is_super_admin) {
    throw new ForbiddenError(
      kind === 'mfa'
        ? 'Bu kullanıcı başka bir ofiste de kayıtlı; iki adımlı doğrulaması yalnızca platform yöneticisi tarafından sıfırlanabilir.'
        : 'Bu kullanıcı başka bir ofiste de kayıtlı; şifresini yalnızca kendisi "Şifremi unuttum" ile yenileyebilir.',
    );
  }
  // G-SEC-11: bağlantı gönderilemeyecekse geri alınamaz adıma hiç geçilmez (kişi hesabının dışında kalmasın)
  if (!isEmailConfigured()) {
    throw new ActionError('E-posta gönderimi yapılandırılmamış: şifre belirleme bağlantısı gönderilemez. Hiçbir değişiklik yapılmadı.', 'email_not_configured');
  }
  const targetEmail = await targetEmailFor(service, userId);
  // Demo ofis gerçek kişiye e-posta göndermez: bağlantı gidemeyecekse işlem yapılmaz
  if (filterDemoRecipients(await isDemoOrg(ctx.org.id), [targetEmail]).length === 0) {
    throw new ActionError('Demo ofiste yalnız test adreslerine e-posta gönderilir; bu kişiye bağlantı gönderilemez. Hiçbir değişiklik yapılmadı.', 'email_blocked');
  }
  const origin = await trustedRequestOrigin();
  return { ctx, service, roles, targetWasPrivileged, targetEmail, origin };
}

/** Şifre belirleme bağlantısı: şifre değiştikten SONRA üretilir; bağlantı yalnız e-posta gövdesine girer (dönüş, kayıt, günlük yok) */
function recoveryLinkSender(service: DB, targetEmail: string, origin: string, kind: ResetAction): () => Promise<{ ok: boolean }> {
  return async () => {
    const { data, error } = await service.auth.admin.generateLink({ type: 'recovery', email: targetEmail });
    const tokenHash = data?.properties?.hashed_token;
    if (error || !tokenHash) return { ok: false };
    const link = `${origin}/admin/auth/callback?token_hash=${encodeURIComponent(tokenHash)}&type=recovery&next=${encodeURIComponent('/admin/sifre-yenile')}${accountLinkSuffix(data.user?.id, tokenHash)}`;
    const sent = await sendPasswordResetEmail(targetEmail, {
      link,
      platform: false,
      reason: kind === 'mfa' ? 'office_mfa' : 'office_password',
      idempotencyKey: `member-reset/${createHash('sha256').update(tokenHash).digest('hex').slice(0, 32)}`,
    });
    // Ayrıntı yalnız güvenli tanımlayıcılarla (bağlantı / jeton / adres yok)
    if (!sent.ok) console.error('[users] reset email failed', { kind, provider: sent.provider, error: sent.error });
    return { ok: sent.ok };
  };
}

async function resetMember(kind: ResetKind, userId: string): Promise<{ email: string }> {
  const { ctx, service, roles, targetWasPrivileged, targetEmail, origin } = await authorizeMemberReset(kind, userId);
  // S-7: geri alınamaz adımdan ÖNCE girişim kaydı (sıkı yol). Yazılamazsa işlem yapılmaz: sıfırlama denetim izi olmadan tamamlanamaz.
  const attempted = await logSecurityEventStrict({
    orgId: ctx.org.id,
    action: 'user.reset_attempt',
    actorId: ctx.user.id,
    targetType: 'user',
    targetId: userId,
    metadata: { kind, actor_role: roles.actorRole, target_role: roles.targetRole, target_was_privileged: targetWasPrivileged, actor_aal: roles.actorAal },
  });
  if (!attempted) throw new ActionError('Denetim kaydı yazılamadığı için işlem yapılmadı. Hiçbir değişiklik olmadı; lütfen tekrar deneyin.', 'audit_unavailable');
  const outcome = await performMemberReset(
    {
      listFactorIds: async (id) => {
        const { data, error } = await service.auth.admin.mfa.listFactors({ userId: id });
        return error ? { error: true } : { ids: data.factors.map((f) => f.id) };
      },
      deleteFactor: async (id, factorId) => ({ ok: !(await service.auth.admin.mfa.deleteFactor({ id: factorId, userId: id })).error }),
      requirePasswordChange: async (id) => ({ ok: !(await service.from('profiles').update({ password_change_required: true }).eq('id', id)).error }),
      setPassword: async (id, password) => ({ ok: !(await service.auth.admin.updateUserById(id, { password })).error }),
      generatePassword: unknownPassword,
      sendRecoveryLink: recoveryLinkSender(service, targetEmail, origin, kind),
    },
    { kind, userId },
  );
  // Sonuç kaydı da sıkı yolla yazılır. İşlem yapılmış olduğundan (şifre değişti, bağlantı gitti) hata döndürülmez; girişim
  // kaydı zaten yazılıdır. Yazılamazsa sessiz kalınmaz (şifre ve bağlantı loglanmaz).
  const recorded = await logSecurityEventStrict({
    orgId: ctx.org.id,
    action: memberResetAuditAction(outcome),
    actorId: ctx.user.id,
    targetType: 'user',
    targetId: userId,
    metadata: memberResetAuditMetadata(outcome, roles),
  });
  if (!recorded) console.error('[users] reset outcome audit failed', { kind, ok: outcome.ok });
  refresh();
  if (!outcome.ok) throw new ActionError([outcome.error, outcome.recovery].filter(Boolean).join(' '));
  return { email: targetEmail };
}

/**
 * Şifreyi sıfırlar: eski şifre kimsenin bilmediği değere çevrilir, hedefin oturum kayıtları ve yenileme jetonları kimlik
 * sunucusunda silinir, kişiye tek kullanımlık şifre belirleme bağlantısı e-postalanır. Yönetici şifre görmez. Başka bir
 * ofisin hesabını ele geçirmeye dönüşmemesi için YALNIZCA sadece bu ekibe üye olan (ve platform yöneticisi olmayan)
 * kullanıcılar için yapılabilir; yönetici ve sahip hesaplarında yalnız sahip (AAL2) yapabilir.
 */
export async function resetMemberPassword(userId: string): Promise<ActionResult<{ email: string }>> {
  return runAction(() => resetMember('password', userId), RESET_LINK_SENT.password);
}

/**
 * Telefonunu kaybeden üyenin iki adımlı doğrulamasını sıfırlar: bütün TOTP faktörleri silinir VE şifre kimsenin bilmediği
 * değere çevrilir (faktör silmek açık oturumları kapatmaz; şifre yenileme kapatır). Kişiye şifre belirleme bağlantısı
 * e-postalanır; şifresini belirler ve doğrulamayı yeniden kurar. Kurallar şifre sıfırlama ile aynıdır.
 */
export async function resetMemberMfa(userId: string): Promise<ActionResult<{ email: string }>> {
  return runAction(() => resetMember('mfa', userId), RESET_LINK_SENT.mfa);
}

/**
 * G-SEC-11 (M-3): şifre belirleme bağlantısını YENİDEN gönderir. Sıfırlamada e-posta gidemediyse (user.reset_link_failed) ya da
 * bağlantının süresi dolduysa üye hesabının dışında kalmasın. Şifreye ve oturumlara dokunmaz; yalnız yeni bağlantı üretir (öncekiler
 * geçersiz olur). Sıfırlamayla AYNI yetki kuralları baştan uygulanır (users.manage, kendine değil, bu ofisin üyesi, yönetici / sahip
 * ve geçmişte öyle olan hedefte yalnız AAL2 sahip, başka ofis / platform yöneticisi değil, e-posta hazır). Yalnız şifre
 * değişikliği bekleyen (password_change_required) üye için yapılır.
 */
export async function resendMemberResetLink(userId: string): Promise<ActionResult<{ email: string }>> {
  return runAction(async () => {
    const { ctx, service, roles, targetWasPrivileged, targetEmail, origin } = await authorizeMemberReset('link', userId);
    const { data: pending, error } = await service.from('profiles').select('password_change_required').eq('id', userId).maybeSingle();
    if (error || !pending) throw new ActionError('Kullanıcı bilgileri doğrulanamadı. Lütfen tekrar deneyin.');
    if (!pending.password_change_required) {
      throw new ActionError('Bu kişi şifre belirleme beklemiyor; bağlantı gerekmez. Şifresini unuttuysa "Şifremi unuttum" kullanabilir.', 'not_pending');
    }
    const sent = await recoveryLinkSender(service, targetEmail, origin, 'link')();
    const recorded = await logSecurityEventStrict({
      orgId: ctx.org.id,
      action: sent.ok ? 'user.reset_link_resent' : 'user.reset_link_failed',
      actorId: ctx.user.id,
      targetType: 'user',
      targetId: userId,
      metadata: {
        kind: 'link',
        actor_role: roles.actorRole,
        target_role: roles.targetRole,
        target_was_privileged: targetWasPrivileged,
        actor_aal: roles.actorAal,
        recovery_email: sent.ok ? 'ok' : 'failed',
      },
    });
    if (!recorded) console.error('[users] reset link audit failed', { ok: sent.ok });
    refresh();
    if (!sent.ok) throw new ActionError('Şifre belirleme bağlantısı e-postayla gönderilemedi. Birazdan yeniden deneyin.', 'email_failed');
    return { email: targetEmail };
  }, 'Şifre belirleme bağlantısı yeniden gönderildi; önceki bağlantılar geçersiz.');
}
