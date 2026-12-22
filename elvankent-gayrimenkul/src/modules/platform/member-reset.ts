/**
 * Ekip üyesi için şifre / iki adımlı doğrulama sıfırlama: yetki kuralı ve işlemin kendisi.
 *
 * G-SEC-11: yönetici artık hiçbir şifre GÖRMEZ. Sıfırlama, hedefin şifresini kimsenin bilmediği rastgele bir değere çevirir
 * (oturumları kapanır) ve hedefin kendi e-posta adresine tek kullanımlık şifre belirleme (kurtarma) bağlantısı gönderir.
 * Eskiden geçici şifre yöneticiye gösteriliyordu; yönetici o şifreyle üye adına giriş yapabiliyor ve sonraki işlemler denetim
 * kaydında üyeye yazılıyordu (kimliğe bürünme, inkâr edilemezlik kaybı).
 *
 * Neden ayrı modül: kural ve adımlar çerçeveden (Next, Supabase istemcisi) bağımsızdır; birim testleri kuralın bütün
 * rol / doğrulama seviyesi birleşimlerini ve her adımın başarısızlığını doğrudan sınar (tests/unit/member-reset.test.mjs).
 *
 * KURAL
 *   - Hedef yönetici (admin) ya da sahip (owner) ise işlemi YALNIZ sahip yapabilir ve sahibin O ANKİ oturumu doğrulama koduyla
 *     açılmış (AAL2) olmalıdır. Doğrulayıcının yalnız tanımlı olması yetmez; hiç doğrulayıcısı olmayan sahip de reddedilir.
 *     Eskiden yalnız "hedef sahip ise işlemi yapan sahip olmalı" kuralı vardı: bir yönetici, başka bir yöneticinin önce
 *     doğrulamasını sıfırlayıp sonra geçici şifresini alarak onun adına oturum açabiliyordu.
 *   - Hedef danışman / editör / izleyici ise önceki davranış sürer (users.manage yetkisi yeterlidir).
 *   - ROL GEÇMİŞİ: hedef bu ofiste DAHA ÖNCE yönetici ya da sahip olmuşsa yine ayrıcalıklı sayılır. Neden: yönetici, başka bir
 *     yöneticinin rolünü danışmana düşürebilir ya da üyeliğini silip danışman olarak yeniden ekleyebilir (veritabanı kuralı
 *     yalnız sahip satırlarını korur; doğrudan API ile de yapılır) ve ardından "danışmanı" sıfırlayabilirdi. Geçmiş, üyelik
 *     tablosundaki tetikleyicinin yazdığı denetim kaydından okunur (member.added / member.role_changed / member.removed);
 *     bu kaydı ofis kullanıcıları ekleyemez, değiştiremez, silemez. Kayıt okunamazsa işlem yapılmaz. Geçmişi eksik ya da
 *     doğrulanamayan (hiç "member.added" satırı olmayan) hedef de ayrıcalıklı sayılır; bakınız historyMarksPrivileged.
 *     SINIR: bu kural hesabın ele geçirilmesini kapatır; yöneticinin başka bir yöneticinin rolünü düşürmesini, hesabını
 *     devre dışı bırakmasını ya da ekipten çıkarmasını ENGELLEMEZ (bunun için veritabanı kuralı değişmelidir; bu değişiklikte yok).
 *
 * OTURUMLAR
 *   - Yönetim API'siyle şifre değişince kimlik sunucusu hedefin oturum kayıtlarını ve yenileme jetonlarını siler (yerel
 *     GoTrue v2.199.0 ile ölçüldü; tests/security/member-reset.test.mjs her koşuda yeniden doğrular).
 *   - Doğrulayıcı silmek oturumu KAPATMAZ (oturum yalnız bir sonraki yenilemede AAL1'e düşer). Bu yüzden doğrulama
 *     sıfırlama her zaman şifreyi de yeniler: faktörler silinir, ardından kimsenin bilmediği rastgele şifre atanır.
 *   - BİLİNEN SINIR: daha önce verilmiş erişim jetonu, süresi dolana kadar veritabanı API'sinde doğrudan kullanılabilir
 *     (panel her istekte oturumu kimlik sunucusuna sorduğu için panel erişimi hemen kesilir). Tam iptal DEĞİLDİR.
 *
 * Rastgele şifre yalnız bu işlem sırasında bellekte durur: dönüş değerine, denetim kaydına, hata iletisine ya da günlüğe girmez.
 */
import type { Json } from '@/types/supabase';

export type MemberRole = 'owner' | 'admin' | 'agent' | 'editor' | 'viewer';
export type ResetKind = 'password' | 'mfa';
export type Aal = 'aal1' | 'aal2';

/** Sıfırlaması yalnız sahibe (ve AAL2 oturuma) bırakılan hedef roller */
export const PRIVILEGED_TARGET_ROLES: readonly MemberRole[] = ['owner', 'admin'];

export type ResetDenial = 'owner_required' | 'mfa_required';

export const RESET_DENIAL_MESSAGE: Record<ResetDenial, string> = {
  owner_required: 'Yönetici ve sahip hesaplarında şifre ve iki adımlı doğrulama sıfırlamayı yalnızca ofis sahibi yapabilir.',
  mfa_required:
    'Bu işlem için oturumunuzu iki adımlı doğrulama koduyla açmış olmanız gerekir. Hesabım sayfasından iki adımlı doğrulamayı kurun, çıkış yapıp kodla yeniden giriş yapın.',
};

/** İşlem reddedilecekse nedenini, serbestse null döndürür. Bilinmeyen rol / seviye her zaman reddedilir. */
export function memberResetDenial(input: { actorRole: string; actorAal: string; targetRole: string; targetWasPrivileged?: boolean }): ResetDenial | null {
  const privileged = (PRIVILEGED_TARGET_ROLES as readonly string[]).includes(input.targetRole);
  const ordinary = input.targetRole === 'agent' || input.targetRole === 'editor' || input.targetRole === 'viewer';
  // Tanımadığımız bir hedef rol, ayrıcalıklı sayılır (kapalı varsayılan). Geçmişte yönetici / sahip olmuş hedef de öyle:
  // yalnız açıkça `false` verildiğinde "geçmişi temiz" kabul edilir (eylem bunu denetim kaydından okuyup verir).
  if (!privileged && ordinary && input.targetWasPrivileged === false) return null;
  if (input.actorRole !== 'owner') return 'owner_required';
  if (input.actorAal !== 'aal2') return 'mfa_required';
  return null;
}

/** Üyelik denetim kaydı satırı (audit_members tetikleyicisinin yazdığı biçim) */
export interface MemberAuditRow {
  action: string;
  metadata: unknown;
}

/**
 * Hedef bu ofiste daha önce yönetici / sahip oldu mu? Girdi: hedefin üyelik olayları (member.added {role},
 * member.role_changed {from, to}, member.removed {role}). Tanınmayan biçimdeki üyelik satırı "oldu" sayılır (kapalı varsayılan).
 */
export function wasPrivilegedMember(rows: readonly MemberAuditRow[]): boolean {
  const hot = (v: unknown) => typeof v === 'string' && (PRIVILEGED_TARGET_ROLES as readonly string[]).includes(v);
  const known = (v: unknown) => typeof v === 'string' && ['owner', 'admin', 'agent', 'editor', 'viewer'].includes(v);
  for (const row of rows) {
    const m = (row.metadata && typeof row.metadata === 'object' ? row.metadata : {}) as Record<string, unknown>;
    if (row.action === 'member.added' || row.action === 'member.removed') {
      if (!known(m.role) || hot(m.role)) return true;
    } else if (row.action === 'member.role_changed') {
      if (!known(m.from) || !known(m.to) || hot(m.from) || hot(m.to)) return true;
    }
  }
  return false;
}

/**
 * Denetim kaydından okunan geçmişe göre hedef ayrıcalıklı sayılmalı mı? Kapalı varsayılan, üç durumda "evet":
 *   - geçmiş eksik okunmuş olabilir (dönen satır sayısı, sunucunun bildirdiği toplamdan az ya da toplam bilinmiyor),
 *   - hedefin HİÇ "member.added" satırı yok (kayıt tetikleyiciden önce açılmış, saklama süresi dolup silinmiş ya da üyelik
 *     satırı ofisler arasında taşınmış olabilir: geçmişi doğrulanamayan üye temiz sayılmaz),
 *   - satırlardan biri yönetici / sahip rolü gösteriyor (wasPrivilegedMember).
 * Satırlar hedefin BÜTÜN ofislerdeki üyelik olaylarıdır (ofis süzgeci yok): üyelik satırı başka ofise taşınıp rolü orada
 * düşürülmüşse o kayıt diğer ofise yazılır; yine de görülür.
 */
export function historyMarksPrivileged(rows: readonly MemberAuditRow[] | null | undefined, total: number | null | undefined): boolean {
  if (!Array.isArray(rows) || typeof total !== 'number' || !Number.isInteger(total) || total !== rows.length) return true;
  if (!rows.some((r) => r.action === 'member.added')) return true;
  return wasPrivilegedMember(rows);
}

/** Rol geçmişi için okunacak denetim olayları */
export const MEMBER_ROLE_AUDIT_ACTIONS = ['member.added', 'member.role_changed', 'member.removed'] as const;

/** Kimlik sunucusu ve profil yazımları: testlerde sahte uygulamayla değiştirilir */
export interface MemberResetDeps {
  listFactorIds(userId: string): Promise<{ ids: string[] } | { error: true }>;
  deleteFactor(userId: string, factorId: string): Promise<{ ok: boolean }>;
  /** İlk girişte şifre değiştirme zorunluluğunu işaretler */
  requirePasswordChange(userId: string): Promise<{ ok: boolean }>;
  /** Yönetim API'siyle şifreyi değiştirir (kimlik sunucusu hedefin oturumlarını ve yenileme jetonlarını siler) */
  setPassword(userId: string, password: string): Promise<{ ok: boolean }>;
  /** Kimsenin bilmediği, gösterilmeyen rastgele şifre (yalnız oturumları kapatmak ve eski şifreyi geçersiz kılmak için) */
  generatePassword(): string;
  /** Hedefin kendi e-posta adresine tek kullanımlık şifre belirleme (kurtarma) bağlantısı gönderir */
  sendRecoveryLink(userId: string): Promise<{ ok: boolean }>;
}

export type StepResult = 'ok' | 'failed' | 'not_attempted' | 'not_requested';

export interface MemberResetOutcome {
  ok: boolean;
  kind: ResetKind;
  mfa: StepResult;
  mfaFactorsFound: number;
  mfaFactorsDeleted: number;
  forceChange: StepResult;
  password: StepResult;
  /** Şifre belirleme bağlantısı e-postası */
  recoveryEmail: StepResult;
  /** Oturum kayıtları ve yenileme jetonları: şifre yenilendiyse kimlik sunucusu siler; yenilenmediyse açık kalır */
  sessions: 'revoked' | 'not_revoked';
  /** Kullanıcıya gösterilecek hata (başarısızlıkta) */
  error: string | null;
  /** Yarım kalan işlem için sıradaki adım (başarısızlıkta) */
  recovery: string | null;
}

/**
 * Sıfırlamayı sırayla yürütür ve her adımın sonucunu ayrı ayrı bildirir. Hiçbir adım sessizce yutulmaz:
 *   password: (1) şifre değiştirme zorunluluğu → (2) rastgele şifre (oturumlar kapanır) → (3) bağlantı e-postası
 *   mfa:      (1) faktörleri listele → (2) hepsini sil → (3) zorunluluk → (4) rastgele şifre → (5) bağlantı e-postası
 * Zorunluluk şifreden ÖNCE işaretlenir: işaret yazılamazsa şifre hiç değişmez. Bağlantı, şifre değiştikten SONRA üretilir
 * (önceki bağlantılar ve oturumlar geçersiz olduktan sonra); gönderilemezse işlem yarım sayılır ve yeniden çalıştırılabilir.
 */
export async function performMemberReset(deps: MemberResetDeps, input: { kind: ResetKind; userId: string }): Promise<MemberResetOutcome> {
  const out: MemberResetOutcome = {
    ok: false,
    kind: input.kind,
    mfa: input.kind === 'mfa' ? 'not_attempted' : 'not_requested',
    mfaFactorsFound: 0,
    mfaFactorsDeleted: 0,
    forceChange: 'not_attempted',
    password: 'not_attempted',
    recoveryEmail: 'not_attempted',
    sessions: 'not_revoked',
    error: null,
    recovery: null,
  };
  const step = async (run: () => Promise<{ ok: boolean }>): Promise<boolean> => {
    try {
      return (await run()).ok === true;
    } catch {
      return false;
    }
  };

  if (input.kind === 'mfa') {
    let listed: { ids: string[] } | { error: true };
    try {
      listed = await deps.listFactorIds(input.userId);
    } catch {
      listed = { error: true };
    }
    if ('error' in listed) {
      out.mfa = 'failed';
      out.error = 'Doğrulama bilgileri okunamadı. Hiçbir değişiklik yapılmadı; lütfen tekrar deneyin.';
      return out;
    }
    out.mfaFactorsFound = listed.ids.length;
    if (listed.ids.length === 0) {
      out.mfa = 'not_attempted';
      out.error = 'Bu kullanıcıda iki adımlı doğrulama kurulu değil.';
      return out;
    }
    for (const id of listed.ids) {
      if (!(await step(() => deps.deleteFactor(input.userId, id)))) {
        out.mfa = 'failed';
        out.error =
          out.mfaFactorsDeleted > 0
            ? 'İki adımlı doğrulama yalnızca kısmen sıfırlandı; şifre ve oturumlar değiştirilmedi.'
            : 'İki adımlı doğrulama sıfırlanamadı. Hiçbir değişiklik yapılmadı.';
        out.recovery = 'İşlemi yeniden çalıştırın; kalan doğrulayıcılar silinip şifre yenilenecek.';
        return out;
      }
      out.mfaFactorsDeleted += 1;
    }
    out.mfa = 'ok';
  }

  // Bundan sonra başarısız olan her adım, doğrulama sıfırlamada YARIM durum demektir: faktörler silinmiş, oturumlar açık
  const half = input.kind === 'mfa';
  const halfRecovery = 'Aynı kullanıcı için "Şifre belirleme bağlantısı gönder" işlemini hemen çalıştırın; şifre yenilenince açık oturumlar kapanır.';

  if (!(await step(() => deps.requirePasswordChange(input.userId)))) {
    out.forceChange = 'failed';
    out.error = half
      ? 'İki adımlı doğrulama sıfırlandı ancak şifre yenilenemedi: kullanıcının açık oturumları KAPATILAMADI.'
      : 'Şifre yenilenemedi. Hiçbir değişiklik yapılmadı; lütfen tekrar deneyin.';
    out.recovery = half ? halfRecovery : null;
    return out;
  }
  out.forceChange = 'ok';

  const password = deps.generatePassword();
  if (!(await step(() => deps.setPassword(input.userId, password)))) {
    out.password = 'failed';
    out.error = half
      ? 'İki adımlı doğrulama sıfırlandı ancak şifre yenilenemedi: kullanıcının açık oturumları KAPATILAMADI.'
      : 'Şifre güncellenemedi. Mevcut şifre ve oturumlar değişmedi; lütfen tekrar deneyin.';
    out.recovery = half ? halfRecovery : null;
    return out;
  }
  out.password = 'ok';
  out.sessions = 'revoked';

  if (!(await step(() => deps.sendRecoveryLink(input.userId)))) {
    out.recoveryEmail = 'failed';
    out.error = 'Şifre sıfırlandı ve açık oturumlar kapatıldı, ancak şifre belirleme bağlantısı e-postayla gönderilemedi.';
    out.recovery = 'İşlemi birazdan yeniden çalıştırın; kişi giriş sayfasındaki "Şifremi unuttum" ile de kendi bağlantısını isteyebilir.';
    return out;
  }
  out.recoveryEmail = 'ok';
  out.ok = true;
  return out;
}

/** Denetim kaydı ayrıntısı: roller ve adım sonuçları. Şifre, jeton ya da oturum bilgisi İÇERMEZ. */
export function memberResetAuditMetadata(
  outcome: MemberResetOutcome,
  roles: { actorRole: string; targetRole: string; actorAal: string; targetWasPrivileged?: boolean },
): Record<string, Json> {
  return {
    kind: outcome.kind,
    actor_role: roles.actorRole,
    target_role: roles.targetRole,
    target_was_privileged: roles.targetWasPrivileged === true,
    actor_aal: roles.actorAal,
    mfa: outcome.mfa,
    mfa_factors_found: outcome.mfaFactorsFound,
    mfa_factors_deleted: outcome.mfaFactorsDeleted,
    force_change: outcome.forceChange,
    password: outcome.password,
    recovery_email: outcome.recoveryEmail,
    sessions: outcome.sessions,
  };
}

/** Denetim kaydındaki olay adı */
export function memberResetAuditAction(outcome: MemberResetOutcome): `user.${string}` {
  if (outcome.ok) return outcome.kind === 'mfa' ? 'user.mfa_reset' : 'user.password_reset';
  // Şifre yenilendi (oturumlar kapandı) ama bağlantı e-postası gitmedi: kişi "Şifremi unuttum" ya da yeniden gönderimle girer
  if (outcome.password === 'ok' && outcome.recoveryEmail === 'failed') return 'user.reset_link_failed';
  // Faktör silinmiş ama şifre yenilenememiş: açık oturum riski taşıyan yarım durum
  if (outcome.kind === 'mfa' && outcome.mfaFactorsDeleted > 0) return 'user.mfa_reset_incomplete';
  return outcome.kind === 'mfa' ? 'user.mfa_reset_failed' : 'user.password_reset_failed';
}
