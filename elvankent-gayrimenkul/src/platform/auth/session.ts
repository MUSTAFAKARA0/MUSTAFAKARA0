import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { isAuthRetryableFetchError, type User } from '@supabase/supabase-js';
import { signingKey } from '@/lib/signing-key';
import { createSessionClient, type DB } from '@/lib/supabase/server';
import { readOrThrow } from '@/lib/supabase/read';
import { requestHostSurface } from '@/platform/tenant/config';
import { platformConsoleAllowed } from '@/platform/tenant/host';
import { getTenantFromRequest, getTenantKeyFromRequest } from '@/platform/tenant/tenant';
import { ForbiddenError, UnauthenticatedError } from '@/platform/actions';
import { logSecurityEvent } from '@/platform/audit';
import { PERMISSIONS, type OrgRole, type Permission } from '@/platform/auth/permissions';
import { resolvePlatformMfaRequired } from '@/platform/auth/platform-mfa';
import { FEATURE_LABELS, type FeatureKey } from '@/platform/features/catalog';
import { resolveFeatureSet, type FeatureSource } from '@/platform/features/resolve';
import { applySiteOnly, SITE_ONLY_CLOSED_FEATURES, SITE_ONLY_CLOSED_PERMISSIONS, SITE_ONLY_MESSAGE, SITE_ONLY_PATH } from '@/platform/features/site-only';
import type { Enums } from '@/types/supabase';

export const ACTIVE_ORG_COOKIE = 'eg_active_org';

/**
 * Oturum alanı: KARAY platformu ile emlak ofisi paneli AYRI oturumlardır.
 *   'platform' → yalnızca /platform/giris ile açılan oturum; /platform açılır, /admin açılmaz
 *   'office'   → /admin/giris ile (veya şifre sıfırlama bağlantısıyla) açılan oturum; /platform açılmaz
 * Aynı kişi hem süper admin hem bir ofisin üyesi olsa bile iki alan arasında geçiş için
 * diğer girişten yeniden şifre girmesi gerekir. Çerez yalnızca alanı seçer; yetkinin kaynağı
 * her zaman veritabanıdır (is_super_admin, üyelikler, RLS) — çerezi değiştirmek yetki vermez.
 */
export const SESSION_SCOPE_COOKIE = 'eg_scope';
export type SessionScope = 'platform' | 'office';

/** Oturum kimliği (Supabase erişim belirtecindeki session_id; belirteç yenilense de aynı kalır) */
export function sessionIdFromAccessToken(token: string | null | undefined): string | null {
  try {
    const payload = JSON.parse(Buffer.from((token ?? '').split('.')[1] ?? '', 'base64url').toString('utf8')) as { session_id?: unknown };
    return typeof payload.session_id === 'string' ? payload.session_id : null;
  } catch {
    return null;
  }
}

/**
 * İmzalı alan değeri: kullanıcıya VE o girişte açılan oturuma bağlıdır. Elle yazılan,
 * başka bir girişten kalan veya başka kullanıcıya ait değer geçersizdir (→ ofis alanı).
 * İmza anahtarı yalnızca sunucudadır; yoksa platform alanı açılmaz (güvenli varsayılan).
 */
export function sessionScopeValue(scope: SessionScope, userId: string, sessionId: string | null): string | null {
  const key = signingKey();
  if (!key || !sessionId) return null;
  const signature = createHmac('sha256', key).update(`eg-scope|${scope}|${userId}|${sessionId}`).digest('base64url');
  return `${scope}.${signature}`;
}

export interface Membership {
  orgId: string;
  slug: string;
  name: string;
  status: Enums<'org_status'>;
  role: OrgRole;
  /** Ofis, sahip ve yöneticiler için iki adımlı doğrulamayı zorunlu kılmış mı */
  requireAdminMfa: boolean;
}

/** İki adımlı doğrulama (TOTP) durumu */
export interface MfaState {
  /** Oturumun doğrulama seviyesi: aal2 = kod girilmiş */
  aal: 'aal1' | 'aal2';
  /** Kurulumu tamamlanmış TOTP faktörü */
  factorId: string | null;
}

export interface PlanInfo {
  id: string | null;
  status: Enums<'subscription_status'> | null;
  limits: { users: number | null; properties: number | null; storageMb: number | null };
  features: { crm: boolean; analytics: boolean; pdf: boolean; customDomain: boolean };
}

export interface SessionUser {
  supabase: DB;
  user: User;
  profile: { fullName: string | null; isSuperAdmin: boolean; passwordChangeRequired: boolean };
  mfa: MfaState;
}

export interface OrgContext extends SessionUser {
  org: { id: string; slug: string; name: string; referencePrefix: string };
  role: OrgRole;
  permissions: ReadonlySet<Permission>;
  memberships: Membership[];
  plan: PlanInfo;
  can: (permission: Permission) => boolean;
  /**
   * P2-0: paket + ofise özel haklardan çözülen özellik kümeleri (tek kaynak: org_feature_set). Bilinmeyen anahtar yoktur.
   * `hasFeature` = okunur (sayfa/menü, veri ve dışa aktarma; paket düşse de); `canUseFeature` = yeni kayıt ve düzenleme.
   */
  features: ReadonlySet<FeatureKey>;
  writableFeatures: ReadonlySet<FeatureKey>;
  featureSource: FeatureSource;
  hasFeature: (key: FeatureKey) => boolean;
  canUseFeature: (key: FeatureKey) => boolean;
  /** "Yalnız site ve ilan" kipi: müşteri izin ve özellikleri `can` / `hasFeature` yanıtından zaten düşmüştür (site-only.ts) */
  siteOnly: boolean;
}

/** Aktif ofisin marka bilgisi (panel başlığı, tema, simge) */
export interface OrgBrand {
  displayName: string | null;
  logoUrl: string | null;
  faviconUrl: string | null;
  primaryColor: string | null;
  accentColor: string | null;
}

interface ContextRow {
  profile: { full_name: string | null; is_super_admin: boolean; password_change_required: boolean } | null;
  memberships: { org_id: string; slug: string; name: string; status: Enums<'org_status'>; role: OrgRole; require_admin_mfa: boolean }[];
  org: { id: string; slug: string; name: string; reference_prefix: string } | null;
  role: OrgRole | null;
  permissions: string[];
  plan: {
    plan_id: string | null;
    subscription_status: Enums<'subscription_status'> | null;
    max_users: number | null;
    max_properties: number | null;
    max_storage_mb: number | null;
    crm_enabled: boolean;
    analytics_enabled: boolean;
    pdf_enabled: boolean;
    custom_domain_enabled: boolean;
  } | null;
  brand: { display_name: string | null; logo_url: string | null; favicon_url: string | null; primary_color: string | null; accent_color: string | null } | null;
}

/**
 * İstek başına TEK oturum yükü (performans): Auth doğrulaması (getUser) ile oturum
 * bağlamı (session_context: profil, üyelikler, aktif ofis, yetkiler, plan, marka)
 * AYNI ANDA istenir → 1 ağ gidiş-dönüşü. Önceden 4–5 ardışık sorgu yapılıyordu.
 * Güvenlik: bağlam, çağıranın RLS yetkileriyle okunur; getUser başarısızsa bağlam atılır.
 * session_context yoksa (migration uygulanmamış) null döner → eski sorgulara dönülür. Başka hata sayfayı durdurur.
 */
const loadSession = cache(async () => {
  const supabase = await createSessionClient();
  const [cookieStore, hostKey] = await Promise.all([cookies(), getTenantKeyFromRequest().catch(() => null)]);
  const preferred = cookieStore.get(ACTIVE_ORG_COOKIE)?.value;
  const [userRes, ctxRes, aalRes] = await Promise.all([
    supabase.auth.getUser(),
    supabase.rpc('session_context', { p_preferred_org: preferred && isUuidLike(preferred) ? preferred : undefined, p_host_key: hostKey ?? undefined }),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);
  // Doğrulama sunucusuna ulaşılamadı: oturum yok sayılıp girişe yönlendirilmez, hata ekranı açılır
  if (isAuthRetryableFetchError(userRes.error)) throw new Error(`Oturum doğrulanamadı: ${userRes.error.message}`);
  if (userRes.error || !userRes.data.user) return null;
  if (ctxRes.error && !['PGRST202', '42883'].includes(ctxRes.error.code)) throw new Error(`Oturum bilgisi yüklenemedi: ${ctxRes.error.message}`);
  const context = ctxRes.error ? null : ((ctxRes.data as unknown as ContextRow | null) ?? null);
  return { supabase, user: userRes.data.user, aal: aalRes.data?.currentLevel === 'aal2' ? ('aal2' as const) : ('aal1' as const), context };
});

function isUuidLike(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/** Oturumdaki kullanıcıyı Auth sunucusunda doğrular (JWT imzası + oturum). */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const loaded = await loadSession();
  if (!loaded) return null;
  const { supabase, user, context } = loaded;
  const profile =
    context?.profile ??
    (context ? null : (await readOrThrow('Profil', supabase.from('profiles').select('full_name, is_super_admin, password_change_required').eq('id', user.id).maybeSingle())).data);
  const factor = (user.factors ?? []).find((f) => f.factor_type === 'totp' && f.status === 'verified');
  return {
    supabase,
    user,
    profile: {
      fullName: profile?.full_name ?? null,
      isSuperAdmin: profile?.is_super_admin ?? false,
      passwordChangeRequired: profile?.password_change_required ?? false,
    },
    mfa: { aal: loaded.aal, factorId: factor?.id ?? null },
  };
});

/** Oturumun alanı (çerez başka bir kullanıcıya aitse veya yoksa: ofis) */
export const getSessionScope = cache(async (): Promise<SessionScope> => {
  // Kiracı (müşteri) alan adında platform oturumu YOKTUR: çerez taşınmış olsa bile yok sayılır
  if (!platformConsoleAllowed(await requestHostSurface())) return 'office';
  const session = await getSessionUser();
  if (!session) return 'office';
  const value = (await cookies()).get(SESSION_SCOPE_COOKIE)?.value;
  if (!value?.startsWith('platform.')) return 'office';
  // getUser() belirteci Auth sunucusunda doğruladı; oturum kimliği aynı belirteçten okunur
  const { data } = await session.supabase.auth.getSession();
  const expected = sessionScopeValue('platform', session.user.id, sessionIdFromAccessToken(data.session?.access_token));
  if (!expected || expected.length !== value.length) return 'office';
  return timingSafeEqual(Buffer.from(expected), Buffer.from(value)) ? 'platform' : 'office';
});

/** Kullanıcının üyelikleri (RLS: yalnızca kendi satırları + ekip) */
export const getMemberships = cache(async (): Promise<Membership[]> => {
  const session = await getSessionUser();
  if (!session) return [];
  const context = (await loadSession())?.context;
  if (context) {
    return context.memberships.map((m) => ({ orgId: m.org_id, slug: m.slug, name: m.name, status: m.status, role: m.role, requireAdminMfa: m.require_admin_mfa }));
  }
  const { data } = await readOrThrow(
    'Üyelikler',
    session.supabase
      .from('organization_members')
      .select('role, status, organization:organizations(id, slug, name, status, require_admin_mfa)')
      .eq('user_id', session.user.id)
      .eq('status', 'active'),
  );
  return (data ?? [])
    .map((m) => {
      const org = Array.isArray(m.organization) ? m.organization[0] : m.organization;
      return org
        ? { orgId: org.id, slug: org.slug, name: org.name, status: org.status, role: m.role, requireAdminMfa: org.require_admin_mfa }
        : null;
    })
    .filter((m): m is Membership => m !== null);
});

/**
 * İki adımlı doğrulama gereksinimi:
 *   'challenge' → kullanıcının kurulu faktörü var, bu oturumda kod girilmedi
 *   'enroll'    → ofis politikası (sahip/yönetici) veya platform politikası
 *                 (süper admin) gereği kurulum yapılmalı
 * Veritabanı (RLS) aynı kuralları ayrıca uygular; bu kontrol kullanıcıyı doğru
 * sayfaya yönlendirmek içindir.
 */
export type MfaRequirement = 'challenge' | 'enroll' | null;

export const getMfaRequirement = cache(async (): Promise<MfaRequirement> => {
  const session = await getSessionUser();
  if (!session) return null;
  if (session.mfa.factorId) return session.mfa.aal === 'aal2' ? null : 'challenge';
  const memberships = await getMemberships();
  const orgRequires = memberships.some((m) => m.requireAdminMfa && (m.role === 'owner' || m.role === 'admin'));
  const platformRequires = session.profile.isSuperAdmin && (await platformAdminMfaRequired());
  return orgRequires || platformRequires ? 'enroll' : null;
});

/** Süper admin için MFA zorunlu mu (P1-A; veritabanı bayrağı, fonksiyon yoksa eski ortam değişkeni) */
export const platformAdminMfaRequired = cache(async (): Promise<boolean> => {
  const session = await getSessionUser();
  if (!session) return false;
  const res = await session.supabase.rpc('platform_admin_mfa_required');
  // Beklenmeyen hata güvenli tarafta "zorunlu" sayılır; teşhis için kaydı düşülür (değer/sır içermez)
  if (res.error && !['PGRST202', '42883'].includes(res.error.code ?? '')) {
    console.error('platform_admin_mfa_required çağrısı başarısız; MFA zorunlu sayıldı', { code: res.error.code ?? 'yok' });
  }
  return resolvePlatformMfaRequired(res, process.env.PLATFORM_ADMIN_MFA_REQUIRED);
});

/** Doğrulama sayfasının adresi (geri dönüş adresiyle) */
export function mfaUrl(next?: string): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? `/admin/dogrulama?next=${encodeURIComponent(next)}` : '/admin/dogrulama';
}

/**
 * Aktif organizasyon bağlamı. Organizasyon, istemciden gelen bir değere göre
 * DEĞİL; kullanıcının veritabanındaki gerçek üyeliklerine göre seçilir.
 * Tercih sırası: seçili organizasyon çerezi → bulunulan alan adının kiracısı →
 * ilk aktif üyelik. Çerez yalnızca bir tercihtir; üyelik yoksa yok sayılır.
 *
 * İÇ KULLANIM: şifre değişikliği kapısını UYGULAMAZ. Yalnız kapıyı kendisi uygulayan requirePageContext / requireOrgContext ve
 * yalnız görünüm için marka (getOrgBrand) kullanır; dışarıya getOrgContext (kapılı) açılır.
 */
const loadOrgContext = cache(async (): Promise<OrgContext | null> => {
  const session = await getSessionUser();
  if (!session) return null;
  // Platform (KARAY) oturumu ofis paneline erişemez: ofis girişi ayrıca yapılmalıdır
  if ((await getSessionScope()) === 'platform') return null;
  // İki adımlı doğrulama tamamlanmadan organizasyon bağlamı verilmez
  if (await getMfaRequirement()) return null;
  const memberships = await getMemberships();
  const active = memberships.filter((m) => m.status === 'active');
  if (active.length === 0) return null;

  // Hızlı yol: session_context aynı seçimi (tercih → alan adı → ilk üyelik) veritabanında yaptı
  const context = (await loadSession())?.context;
  if (context?.org && context.role) {
    const ctx = buildOrgContext(session, memberships, context.org, context.role, context.permissions, context.plan ? [context.plan] : []);
    return withFeatures(ctx, await ctx.supabase.rpc('org_feature_set', { p_org: ctx.org.id }));
  }

  const cookieStore = await cookies();
  const preferred = cookieStore.get(ACTIVE_ORG_COOKIE)?.value;
  let chosen = active.find((m) => m.orgId === preferred);
  if (!chosen) {
    const tenant = await getTenantFromRequest().catch(() => null);
    chosen = active.find((m) => m.orgId === tenant?.id) ?? active[0];
  }

  const [{ data: org }, { data: perms }, { data: plan }, featureRes] = await Promise.all([
    readOrThrow('Ofis bilgisi', session.supabase.from('organizations').select('id, slug, name, reference_prefix').eq('id', chosen.orgId).single()),
    readOrThrow('Yetkiler', session.supabase.from('role_permissions').select('permission').eq('role', chosen.role)),
    readOrThrow('Paket bilgisi', session.supabase.rpc('org_plan', { p_org: chosen.orgId })),
    session.supabase.rpc('org_feature_set', { p_org: chosen.orgId }),
  ]);
  if (!org) return null;
  return withFeatures(buildOrgContext(session, memberships, org, chosen.role, (perms ?? []).map((p) => p.permission), plan ?? []), featureRes);
});

/**
 * Aktif organizasyon bağlamı (bkz. loadOrgContext). G-SEC-11 (M-1): şifre değişikliği bekleyen (password_change_required)
 * kullanıcıya bağlam VERİLMEZ (null). Doğrudan getOrgContext kullanan bütün uçlar (dışa aktarma, kişisel veri, analitik,
 * bildirim zili, QR, marka, görev hedefi, sunucu eylemleri) böylece tek yerden kapanır: oturumsuz gibi 401 / boş sonuç döner.
 * Kişi yalnız Hesabım'da şifresini değiştirebilir (requirePageContext + allowPasswordChangePending) ve çıkış yapabilir.
 */
export const getOrgContext = cache(async (): Promise<OrgContext | null> => {
  const ctx = await loadOrgContext();
  return ctx && !ctx.profile.passwordChangeRequired ? ctx : null;
});

/**
 * Özellik kümesini ekler (her istekte veritabanından; paket değişikliği bir sonraki istekte geçerlidir, önbellek yok).
 * Fonksiyon yoksa (FM uygulanmamış) bugünkü plan bayrakları; geçici hatada okuma bugünkü bayraklar, yazma kapalı; yetki
 * hatası = boş küme (fail-closed, teşhis kaydıyla).
 */
type FeatureFields = 'features' | 'writableFeatures' | 'featureSource' | 'hasFeature' | 'canUseFeature' | 'siteOnly';

function withFeatures(ctx: Omit<OrgContext, FeatureFields>, res: { data: unknown; error: { code?: string } | null }): OrgContext {
  const resolved = resolveFeatureSet(res, ctx.plan.features);
  if (resolved.source === 'degraded' || resolved.source === 'none') {
    // Teşhis: yalnız güvenli tanımlayıcılar (hata kodu, ofis kimliği); kişisel veri ya da sır yok
    console.error('org_feature_set çağrısı başarısız', { code: res.error?.code ?? 'yok', org: ctx.org.id, source: resolved.source });
  }
  const { permissions, readable, writable, siteOnly } = applySiteOnly({ permissions: ctx.permissions, readable: resolved.readable, writable: resolved.writable });
  return {
    ...ctx,
    permissions,
    can: (permission) => permissions.has(permission),
    features: readable,
    writableFeatures: writable,
    featureSource: resolved.source,
    hasFeature: (key) => readable.has(key),
    canUseFeature: (key) => writable.has(key),
    siteOnly,
  };
}

function buildOrgContext(
  session: SessionUser,
  memberships: Membership[],
  org: { id: string; slug: string; name: string; reference_prefix: string },
  role: OrgRole,
  permissionList: string[],
  plan: NonNullable<ContextRow['plan']>[],
): Omit<OrgContext, FeatureFields> {
  const known = new Set<string>(PERMISSIONS);
  const permissions = new Set(permissionList.filter((p): p is Permission => known.has(p)));
  const p = plan[0];

  return {
    ...session,
    org: { id: org.id, slug: org.slug, name: org.name, referencePrefix: org.reference_prefix },
    role,
    permissions,
    memberships,
    plan: {
      id: p?.plan_id ?? null,
      status: p?.subscription_status ?? null,
      limits: { users: p?.max_users ?? null, properties: p?.max_properties ?? null, storageMb: p?.max_storage_mb ?? null },
      features: {
        crm: p?.crm_enabled ?? false,
        analytics: p?.analytics_enabled ?? false,
        pdf: p?.pdf_enabled ?? false,
        customDomain: p?.custom_domain_enabled ?? false,
      },
    },
    can: (permission) => permissions.has(permission),
  };
}

/**
 * Aktif ofisin marka bilgisi (panel başlığı/teması). session_context ile aynı çağrıda gelir;
 * yoksa tek sorgu (RLS: yalnızca üyesi olduğu ofis).
 */
export const getOrgBrand = cache(async (): Promise<OrgBrand | null> => {
  // Yalnız görünüm (tema / logo): Hesabım sayfası şifre değişikliği beklerken de ofis temasıyla açılır
  const ctx = await loadOrgContext();
  if (!ctx) return null;
  const context = (await loadSession())?.context;
  const b =
    context?.org?.id === ctx.org.id
      ? context.brand
      : (await readOrThrow('Ofis ayarları', ctx.supabase.from('organization_settings').select('display_name, logo_url, favicon_url, primary_color, accent_color').eq('organization_id', ctx.org.id).maybeSingle())).data;
  if (!b) return null;
  return { displayName: b.display_name, logoUrl: b.logo_url, faviconUrl: b.favicon_url, primaryColor: b.primary_color, accentColor: b.accent_color };
});

/**
 * G-SEC-11: şifre değişikliği bekleyen (password_change_required) kullanıcının panelde gidebileceği tek sayfa ve iletisi.
 * Şifre değiştirme (updatePassword), çıkış ve iki adımlı doğrulama eylemleri oturum kullanıcısıyla (getSessionUser) çalışır,
 * bu kapıdan geçmez; böylece kişi kilitlenmez: şifresini değiştirebilir ya da çıkış yapabilir.
 */
export const PASSWORD_CHANGE_PATH = '/admin/hesap?sifre=degistir';
export const PASSWORD_CHANGE_REQUIRED_MESSAGE = 'Devam etmeden önce Hesabım sayfasından yeni şifrenizi belirleyin.';

/** Server action / route handler: oturum + organizasyon zorunlu. Şifre değişikliği bekleyen kullanıcı işlem yapamaz. */
export async function requireOrgContext(): Promise<OrgContext> {
  const ctx = await loadOrgContext();
  if (!ctx) {
    if (!(await getSessionUser())) throw new UnauthenticatedError();
    if ((await getSessionScope()) === 'platform') throw new ForbiddenError('Ofis paneli için ofis giriş sayfasından oturum açın.');
    if (await getMfaRequirement()) throw new ForbiddenError('Bu işlem için iki adımlı doğrulama gerekiyor. Sayfayı yenileyip doğrulama kodunu girin.');
    throw new ForbiddenError('Aktif bir organizasyon üyeliğiniz bulunmuyor.');
  }
  if (ctx.profile.passwordChangeRequired) throw new ForbiddenError(PASSWORD_CHANGE_REQUIRED_MESSAGE);
  return ctx;
}

/**
 * Server action / route handler: yetki zorunlu. Yetkisiz deneme güvenlik
 * kaydına yazılır. (Buton gizlemek güvenlik değildir; RLS ayrıca korur.)
 */
export async function requirePermission(permission: Permission): Promise<OrgContext> {
  const ctx = await requireOrgContext();
  if (SITE_ONLY_CLOSED_PERMISSIONS.has(permission)) requireCustomerArea(ctx);
  if (!ctx.can(permission)) {
    await logSecurityEvent({
      orgId: ctx.org.id,
      action: 'auth.forbidden',
      actorId: ctx.user.id,
      metadata: { permission, role: ctx.role },
    });
    throw new ForbiddenError();
  }
  return ctx;
}

/**
 * "Yalnız site ve ilan" kipinde müşteri alanı kapalıdır. `leads.*`, `appointments.*`, `collections.*` izni isteyen eylemler bunu
 * requirePermission içinde alır; başka izinle (ayar, kullanıcı yönetimi) müşteri verisine dokunan eylemler ayrıca çağırır.
 */
export function requireCustomerArea(ctx: Pick<OrgContext, 'siteOnly'>): void {
  if (ctx.siteOnly) throw new ForbiddenError(SITE_ONLY_MESSAGE);
}

/** Aynı kapı, sayfa için: açıklama sayfasına yönlendirir (doğrudan adres de kapalı) */
export function requireCustomerAreaPage(ctx: Pick<OrgContext, 'siteOnly'>): void {
  if (ctx.siteOnly) redirect(SITE_ONLY_PATH);
}

/**
 * Server action: yeni kayıt / düzenleme için özellik paketin (ya da etkin abonelikle ofis hakkının) içinde değilse reddeder.
 * Veritabanı korumaları ayrıca ve son olarak karar verir.
 */
export function requireFeatureKey(ctx: OrgContext, key: FeatureKey): void {
  if (SITE_ONLY_CLOSED_FEATURES.has(key)) requireCustomerArea(ctx);
  if (!ctx.canUseFeature(key)) {
    if (ctx.featureSource === 'degraded') throw new ForbiddenError('Paket yetkisi şu anda doğrulanamadı. Lütfen biraz sonra tekrar deneyin.');
    throw new ForbiddenError(`${FEATURE_LABELS[key]} özelliği paketinizde bulunmuyor.`);
  }
}

/**
 * Sayfalar için: oturum yoksa girişe, organizasyon yoksa erişim sayfasına yönlendirir. Şifre değişikliği bekleyen kullanıcı
 * (G-SEC-11) her panel sayfasından şifre değiştirme ekranına yönlendirilir; yalnız o ekran (Hesabım) ve onu saran panel
 * düzeni `allowPasswordChangePending` ile açılır. Sıra: oturum → platform alanı → iki adımlı doğrulama → şifre değişikliği;
 * doğrulama ve şifre sayfaları bu kapıyı çağırmadığı için döngü oluşmaz.
 */
export async function requirePageContext(next?: string, options: { allowPasswordChangePending?: boolean } = {}): Promise<OrgContext> {
  const ctx = await loadOrgContext();
  if (ctx) {
    if (ctx.profile.passwordChangeRequired && !options.allowPasswordChangePending) redirect(PASSWORD_CHANGE_PATH);
    return ctx;
  }
  if (!(await getSessionUser())) redirect(next ? `/admin/giris?next=${encodeURIComponent(next)}` : '/admin/giris');
  if ((await getSessionScope()) === 'platform') redirect('/admin/giris?alan=platform');
  if (await getMfaRequirement()) redirect(mfaUrl(next));
  redirect('/admin/erisim-yok');
}

/** Sayfalar için yetki: yoksa yetkisiz sayfasına yönlendirir. */
export async function requirePagePermission(permission: Permission): Promise<OrgContext> {
  const ctx = await requirePageContext();
  if (SITE_ONLY_CLOSED_PERMISSIONS.has(permission)) requireCustomerAreaPage(ctx);
  if (!ctx.can(permission)) redirect(`/admin/yetkisiz?izin=${encodeURIComponent(permission)}`);
  return ctx;
}

/** Süper admin (platform). Veritabanı fonksiyonları ayrıca is_super_admin() doğrular. */
export async function requireSuperAdmin(): Promise<SessionUser> {
  const session = await getSessionUser();
  if (!session) throw new UnauthenticatedError();
  if (session.profile.isSuperAdmin && (await getSessionScope()) !== 'platform') {
    throw new ForbiddenError('Platform işlemleri için platform girişinden oturum açın.');
  }
  if (session.profile.isSuperAdmin && (await getMfaRequirement())) throw new ForbiddenError('Bu işlem için iki adımlı doğrulama gerekiyor.');
  if (!session.profile.isSuperAdmin) {
    await logSecurityEvent({ orgId: null, action: 'auth.forbidden', actorId: session.user.id, metadata: { area: 'platform' } });
    throw new ForbiddenError();
  }
  return session;
}

export async function requireSuperAdminPage(): Promise<SessionUser> {
  // Proxy kiracı alan adında /platform'u zaten 404 yapar; sunucuda da aynı kural
  if (!platformConsoleAllowed(await requestHostSurface())) notFound();
  const session = await getSessionUser();
  if (!session) redirect('/platform/giris');
  if (!session.profile.isSuperAdmin) {
    // Kiracı (emlak ofisi) kullanıcısı için platform alanı YOKTUR: 404 (varlığı da gösterilmez).
    // Adresi elle yazma denemesi güvenlik kaydına işlenir.
    await logSecurityEvent({ orgId: null, action: 'auth.forbidden', actorId: session.user.id, metadata: { area: 'platform' } });
    notFound();
  }
  // Ofis panelinden açılmış oturumla platforma geçilemez: platform girişi (şifre) gerekir
  if ((await getSessionScope()) !== 'platform') redirect('/platform/giris');
  if (await getMfaRequirement()) redirect(mfaUrl('/platform'));
  return session;
}
