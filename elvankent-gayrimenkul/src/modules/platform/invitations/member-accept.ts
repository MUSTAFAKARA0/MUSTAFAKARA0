import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { maskEmail } from '@/lib/format';
import { getRequestFingerprint } from '@/lib/request';
import { createAnonClient, createServiceClient, createSessionClient, type DB } from '@/lib/supabase/server';
import { logSecurityEvent } from '@/platform/audit';
import { authPasswordErrorMessage, passwordSchema } from '@/platform/auth/password-policy';
import { ROLE_LABELS } from '@/platform/auth/permissions';
import { writeSessionScopeCookie } from '@/platform/auth/scope-cookie';
import { ACTIVE_ORG_COOKIE } from '@/platform/auth/session';
import { SIGN_IN_LIMITED_MESSAGE, throttleSignIn } from '@/platform/sign-in-throttle';
import { memberInviteInfraMissing } from '@/modules/platform/invitations/member-invite';
import { hashInvitationToken } from '@/modules/platform/invitations/token';

/**
 * Ekip davetini kabul / ret (G-4). Sahip davetiyle aynı bağlantı biçimi ve aynı ekran kullanılır; sunucu eylemi
 * (app/actions/invitation.ts) token'ı önce burada arar.
 *
 *  • Üyelik yalnız davetli "Daveti kabul et" dediğinde, veritabanındaki member_invite_accept ile oluşur.
 *  • Hesabı olmayan davetli şifresini belirler (hesap o anda açılır; e-posta bağlantıyla doğrulanmıştır).
 *  • Hesabı olan davetli MEVCUT şifresiyle kimliğini kanıtlar; şifre ayrı, kalıcı olmayan bir istemciyle doğrulanır ve
 *    kabul edilmeden oturum açılmaz. Veritabanı, kabul eden hesabın e-postasını davetle karşılaştırır.
 *  • Başka ofise bağlı hesap eski kuralla reddedilir; bu bilgi yalnız davetliye (bağlantının sahibine) gösterilir.
 *  • İstemciden yalnız token, niyet ve şifre alınır; yönlendirme sabittir. Token loglanmaz, hata mesajına girmez.
 */

const INVALID =
  'Bu davet artık geçerli değil. Bağlantının süresi dolmuş, daha önce kullanılmış, reddedilmiş veya iptal edilmiş olabilir. Yeni davet için ofis yöneticinizle iletişime geçin.';
const RATE_LIMITED = 'Kısa sürede çok fazla deneme yapıldı. Lütfen birkaç dakika sonra tekrar deneyin.';
const UNAVAILABLE = 'Davet şu anda işlenemiyor. Lütfen daha sonra tekrar deneyin.';

export type MemberInviteAnswer = { error?: string; invalid?: boolean; declined?: boolean; mfaRequired?: boolean };

const MEMBER_ERRORS: Record<string, string> = {
  unavailable: 'Bu hesap başka bir ofise bağlı olduğu için daveti kabul edemiyor. KARAYS destek ile iletişime geçin.',
  plan_limit:
    'Ofisin kullanıcı sınırı dolu olduğu için davet şu anda kabul edilemiyor. Sizi davet eden ofis yöneticisine bildirin; yer açılınca aynı bağlantıyı kullanabilirsiniz.',
  restricted: 'Ofisin aboneliği kısıtlı olduğu için davet şu anda kabul edilemiyor. Sizi davet eden ofis yöneticisine bildirin.',
  already_member: 'Bu ofisin zaten üyesisiniz. Giriş sayfasından devam edebilirsiniz.',
  mfa_required: 'Bu hesapta iki adımlı doğrulama açık; daveti kabul etmek için doğrulama kodu gerekir.',
};

export type MemberInviteRow = {
  organization: string;
  email: string;
  fullName: string;
  role: string;
  expiresAt: string;
  mode: 'create' | 'signin';
  accountId: string | null;
  acceptable: boolean;
};

/** Token bir ekip daveti mi? Değilse (ya da altyapı yoksa) null: çağıran sahip daveti yoluna devam eder. Başarısızlık burada kayda geçmez. */
export async function findMemberInvite(service: DB, hash: string, ipHash: string): Promise<MemberInviteRow | 'rate_limited' | 'unavailable' | null> {
  const { data, error } = await service.rpc('member_invite_lookup', { p_token_hash: hash, p_ip_hash: ipHash });
  if (error) return memberInviteInfraMissing(error) ? null : 'unavailable';
  const row = data?.[0];
  if (!row) return 'unavailable';
  if (row.result === 'rate_limited') return 'rate_limited';
  if (row.result !== 'ok' || !row.invite_email || !row.organization_name || !row.invite_role || !row.invite_expires_at) return null;
  return {
    organization: row.organization_name,
    email: row.invite_email,
    fullName: row.invite_full_name ?? '',
    role: ROLE_LABELS[row.invite_role],
    expiresAt: row.invite_expires_at,
    mode: row.mode === 'signin' ? 'signin' : 'create',
    accountId: row.account_id,
    acceptable: row.acceptable !== false,
  };
}

/** Oturum: Supabase Auth'un normal şifreli girişi; iki adımlı doğrulama kuruluysa kod ekranına gider */
async function openOfficeSession(email: string, password: string, userId: string, orgId: string, ipHash: string): Promise<never> {
  const supabase = await createSessionClient();
  const signIn = await supabase.auth.signInWithPassword({ email, password });
  if (signIn.error || !signIn.data.user) redirect('/admin/giris');
  await logSecurityEvent({ orgId, action: 'auth.login_success', actorId: userId, ipHash, metadata: { area: 'office', via: 'invitation' } });
  await writeSessionScopeCookie('office', userId, signIn.data.session?.access_token);
  // Aktif ofis: davetin organizasyonu (istemciden değil)
  (await cookies()).set(ACTIVE_ORG_COOKIE, orgId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 180,
  });
  if ((signIn.data.user.factors ?? []).some((f) => f.status === 'verified')) redirect(`/admin/dogrulama?next=${encodeURIComponent('/admin')}`);
  redirect('/admin');
}

/**
 * Ekip daveti: kabul ya da ret. İstemciden yalnız token, niyet (kabul / ret) ve şifre alınır; ofis, e-posta, rol ve
 * "hesap var mı" sunucudaki davetten gelir. Üyeliği veritabanı (member_invite_accept) yazar. Token ekip daveti değilse
 * null döner.
 */
export async function answerMemberInvite(token: string, formData: FormData): Promise<MemberInviteAnswer | null> {
  const service = createServiceClient();
  if (!service) return { error: UNAVAILABLE };
  const { ipHash } = await getRequestFingerprint();
  const hash = hashInvitationToken(token);
  const invite = await findMemberInvite(service, hash, ipHash);
  if (invite === 'rate_limited') return { error: RATE_LIMITED };
  if (invite === 'unavailable') return { error: UNAVAILABLE };
  // Ekip daveti değil: çağıran sahip daveti yoluna devam eder
  if (!invite) return null;
  const intent = formData.get('intent');
  if (intent === 'decline') {
    const { data, error } = await service.rpc('member_invite_decline', { p_token_hash: hash, p_ip_hash: ipHash });
    if (error) return { error: UNAVAILABLE };
    if (data === 'rate_limited') return { error: RATE_LIMITED };
    return data === 'ok' ? { declined: true } : { error: INVALID, invalid: true };
  }
  // Açık onay: yalnız "Daveti kabul et" düğmesi üyelik oluşturur
  if (intent !== 'accept') return { error: 'Daveti kabul etmek ya da reddetmek için ilgili düğmeyi kullanın.' };

  const password = String(formData.get('password') ?? '');
  let userId: string;
  let created = false;
  let aal2 = false;
  if (invite.mode === 'signin') {
    if (!password) return { error: 'Daveti kabul etmek için hesabınızın şifresini girin.' };
    // Kimlik kanıtı: şifre ayrı, kalıcı olmayan istemciyle doğrulanır (kabulden önce oturum açılmaz)
    const probe = createAnonClient();
    // Giriş ekranıyla aynı istemci sınırı: Supabase Auth'tan ÖNCE denetlenir, başarısızlık aynı sayaca yazılır
    const attempt = await throttleSignIn(ipHash, async () => {
      const result = await probe.auth.signInWithPassword({ email: invite.email, password });
      if (result.error || !result.data.user) {
        await logSecurityEvent({
          orgId: null,
          action: 'auth.login_failed',
          metadata: { email: maskEmail(invite.email), reason: result.error?.status === 429 ? 'rate_limited' : 'invalid_credentials', via: 'invitation' },
          ipHash,
        });
      }
      return result;
    });
    if (attempt.limited) return { error: SIGN_IN_LIMITED_MESSAGE };
    const check = attempt.value;
    if (check.error || !check.data.user) {
      // Başarısız deneme IP sınırına yazılır (üyelik oluşmaz: kullanıcı kimliği yok)
      await service.rpc('member_invite_accept', { p_token_hash: hash, p_user: null, p_ip_hash: ipHash });
      return {
        error:
          check.error?.status === 429
            ? RATE_LIMITED
            : 'Şifre hatalı. Hesabınızın mevcut şifresini girin; unuttuysanız giriş sayfasındaki "Şifremi unuttum" ile yenileyebilirsiniz.',
      };
    }
    userId = check.data.user.id;
    // İki adımlı doğrulaması kurulu hesap: şifre tek başına yetmez; kod aynı geçici oturumda doğrulanır (veritabanı da
    // doğrulanmış etkeni olan hesabı p_aal2 olmadan kabul etmez)
    const factors = (check.data.user.factors ?? []).filter((f) => f.status === 'verified');
    const totps = factors.filter((f) => f.factor_type === 'totp');
    if (factors.length > 0 && totps.length === 0) {
      // Kod uygulaması dışında bir doğrulama etkeni: bu ekranda doğrulanamaz (veritabanı da kabul etmez)
      await probe.auth.signOut({ scope: 'local' }).catch(() => undefined);
      return { error: 'Bu hesaptaki iki adımlı doğrulama türü davet ekranında desteklenmiyor. KARAYS destek ile iletişime geçin.' };
    }
    if (totps.length > 0) {
      const code = String(formData.get('code') ?? '').replace(/\s+/g, '');
      // Hesapta birden çok doğrulayıcı olabilir: kod herhangi biriyle doğrulanırsa yeterlidir
      let verified = false;
      if (/^\d{6}$/.test(code)) {
        for (const f of totps) {
          const v = await probe.auth.mfa.challengeAndVerify({ factorId: f.id, code }).catch(() => null);
          if (v && !v.error) {
            verified = true;
            break;
          }
        }
      }
      if (!verified) {
        await probe.auth.signOut({ scope: 'local' }).catch(() => undefined);
        if (!code) return { mfaRequired: true };
        // Yanlış kod: başarısız deneme IP sınırına yazılır
        await service.rpc('member_invite_accept', { p_token_hash: hash, p_user: null, p_ip_hash: ipHash });
        return { mfaRequired: true, error: 'Doğrulama kodu hatalı ya da süresi dolmuş. Uygulamanızdaki güncel 6 haneli kodu girin.' };
      }
      aal2 = true;
    }
    // Yalnız bu geçici oturum kapanır; kişinin başka cihazlardaki oturumlarına dokunulmaz
    await probe.auth.signOut({ scope: 'local' }).catch(() => undefined);
  } else {
    const parsed = passwordSchema.safeParse(password);
    if (!parsed.success) return { error: parsed.error.issues[0]?.message };
    if (password !== String(formData.get('confirm') ?? '')) return { error: 'Şifreler birbiriyle eşleşmiyor.' };
    // Başka ofise bağlı / platform hesabı: hesaba dokunulmadan (şifre belirlenmeden) reddedilir
    if (invite.accountId && !invite.acceptable) return { error: MEMBER_ERRORS.unavailable };
    if (invite.accountId) {
      // Hiç etkinleştirilmemiş (şifresiz) hesap: bağlantı e-postaya gittiği için şifre burada belirlenir
      const updated = await service.auth.admin.updateUserById(invite.accountId, { password: parsed.data, email_confirm: true });
      if (updated.error) return { error: authPasswordErrorMessage(updated.error.message) };
      userId = invite.accountId;
    } else {
      const { data, error } = await service.auth.admin.createUser({
        email: invite.email,
        password: parsed.data,
        email_confirm: true,
        user_metadata: { full_name: invite.fullName },
      });
      if (error || !data?.user) {
        if (error?.code === 'email_exists') return { error: 'Davet şu anda işlenemedi. Sayfayı yenileyip tekrar deneyin.' };
        return { error: authPasswordErrorMessage(error?.message ?? '') };
      }
      userId = data.user.id;
      created = true;
    }
  }

  const { data, error } = await service.rpc('member_invite_accept', { p_token_hash: hash, p_user: userId, p_ip_hash: ipHash, p_aal2: aal2 });
  const claim = data?.[0];
  // Yanıt alınamadıysa (ağ / zaman aşımı) kabul veritabanında tamamlanmış olabilir: hesap SİLİNMEZ
  if (error || !claim) return { error: UNAVAILABLE };
  if (claim.result !== 'ok' || !claim.organization_id) {
    // Kabul kesin olarak reddedildi: bu istekte açılan hesap üyeliksiz kalmasın
    if (created) {
      const removed = await service.auth.admin.deleteUser(userId);
      if (removed.error) console.error('[member-invite] kabul reddedildi, açılan hesap silinemedi', { code: removed.error.code });
    }
    if (claim.result === 'rate_limited') return { error: RATE_LIMITED };
    return MEMBER_ERRORS[claim.result] ? { error: MEMBER_ERRORS[claim.result] } : { error: INVALID, invalid: true };
  }
  if (invite.mode === 'create') {
    await service
      .from('profiles')
      .update({ password_change_required: false, ...(created && invite.fullName ? { full_name: invite.fullName } : {}) })
      .eq('id', userId);
  }
  return openOfficeSession(invite.email, password, userId, claim.organization_id, ipHash);
}
