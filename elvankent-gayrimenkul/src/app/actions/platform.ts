'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { z } from 'zod';
import * as domains from '@/modules/domains/service';
import { cacheTags } from '@/lib/cache-tags';
import { isUuid } from '@/lib/utils';
import { ActionError, assertNoDbError, ForbiddenError, runAction, type ActionResult } from '@/platform/actions';
import { requireSuperAdmin } from '@/platform/auth/session';
import type { CreateOrgInput } from '@/modules/platform/org-schema';
import { getPlanMatrix } from '@/modules/platform/queries';
import { legacyFlagsFromMatrix } from '@/platform/features/resolve';
import { siteOnlyRecordSummary } from '@/platform/features/site-only';
import { provisionOrganization, type OwnerAccountState } from '@/modules/platform/provisioning';
import { revokeOwnerInvitation, sendInitialOwnerInvitation, sendOwnerInvitation, type InitialInvitation } from '@/modules/platform/invitations/service';
import { disabledFamilies } from '@/modules/platform/design-access';
import type { ExtensionPaymentInput } from '@/modules/billing/extension-payment';
import { assignOrganizationPlan, setTrialEnd, type PlanAssignOutcome } from '@/modules/billing/plan-assign';
import { PLAN_AAL2_REQUIRED } from '@/modules/billing/subscription-term';
import { listPlatformOrgs } from '@/modules/platform/queries';
import { getOrgSetup, reopenSetup } from '@/site-editor/setup';
import { DESIGN_FAMILIES } from '@/site-factory/families';
import { refreshPublicSite } from '@/site-editor/cache';

/**
 * Süper admin işlemleri. Yetki hem burada (requireSuperAdmin) hem de her
 * veritabanı fonksiyonunun içinde (assert_super_admin) doğrulanır.
 */

function refreshTenants(orgId?: string) {
  if (orgId) refreshPublicSite(orgId);
  else updateTag(cacheTags.tenants);
  revalidatePath('/platform', 'layout');
}

/**
 * Yeni organizasyon + sahip hesabı (yoksa etkinleştirilmemiş açılır ve bekleyen davet oluşturulur).
 * PILOT: davet e-postası açılıştan hemen sonra KENDİLİĞİNDEN gönderilir; gönderilemezse organizasyon kalır, sonuç
 * ekranda gösterilir ve "Davet gönder" ile yeniden denenir. İlk kurulum açıksa (bekleyen migration I) ofisin seçebileceği
 * tasarımlar başlangıçta katalogda açık ailelerin tamamıdır; KARAYS Site › Tema › "Ofisin seçebileceği tasarımlar"
 * bölümünden daraltır (aynı izin mekanizması).
 */
export async function createOrganization(
  raw: CreateOrgInput,
): Promise<ActionResult<{ id: string; ownerEmail: string; ownerAccount: OwnerAccountState; invitation: InitialInvitation; warnings: string[] }>> {
  return runAction(async () => {
    const session = await requireSuperAdmin();
    const created = await provisionOrganization(session, raw);
    refreshTenants();
    // Organizasyon açıldı: bundan sonraki adımların hatası açılışı geri almaz, sonuç ekranında uyarı olarak gösterilir
    const warnings: string[] = [];
    try {
      const { setup } = await getOrgSetup(session.supabase, created.id);
      if (setup && setup.state !== 'setup_completed') {
        const { disabled } = await disabledFamilies(session.supabase);
        const families = DESIGN_FAMILIES.map((f) => f.id).filter((id) => !disabled.has(id));
        const grant = await session.supabase.rpc('platform_set_org_design_families', { p_org: created.id, p_families: families });
        if (grant.error) {
          console.warn('[setup] family grant failed', { org: created.id, code: grant.error.code });
          warnings.push('Ofisin seçebileceği tasarımlar kaydedilemedi; sahip kurulumu tamamlayamaz. Site › Tema › "Ofisin seçebileceği tasarımlar" bölümünden kaydedin.');
        }
      }
    } catch {
      warnings.push('İlk kurulum durumu okunamadı; Site › Tema bölümünden ofisin seçebileceği tasarımları kontrol edin.');
    }
    const invitation = await sendInitialOwnerInvitation(session, created.id, created.ownerAccount);
    if (invitation.status === 'sent' && invitation.warning) warnings.push(invitation.warning);
    return { ...created, invitation, warnings };
  });
}

/**
 * PILOT · Tek seferlik tasarım seçimini yeniden açar (yalnız süper admin; veritabanı assert_super_admin ve
 * site.setup_reopened denetim kaydı). Sahip bir sonraki girişte kurulumun tasarım adımına yönlenir.
 */
export async function reopenOrgSetupAction(orgId: string): Promise<ActionResult<{ state: string }>> {
  return runAction(async () => {
    const session = await requireSuperAdmin();
    if (!isUuid(orgId)) throw new ActionError('Ofis bulunamadı.');
    const state = await reopenSetup(session.supabase, orgId);
    revalidatePath(`/platform/organizasyonlar/${orgId}`);
    return { state };
  }, 'Tasarım seçimi yeniden açıldı. Ofis sahibi bir sonraki girişte tasarımını yeniden seçer.');
}

/**
 * Sahip davetini gönderir / tekrar gönderir / iptal edilmişse yeniden açar (P0.4). İstemciden
 * yalnızca organizasyon kimliği gelir; e-posta, kullanıcı ve rol veritabanında belirlenir.
 */
export async function sendOwnerInvitationAction(orgId: string): Promise<ActionResult<{ email: string; expiresAt: string }>> {
  return runAction(async () => {
    const session = await requireSuperAdmin();
    if (!isUuid(orgId)) throw new ActionError('Ofis bulunamadı.');
    try {
      return await sendOwnerInvitation(session, orgId);
    } finally {
      // E-posta gidemese de davet yenilenmiştir: durum ve gönderim zamanı ekranda güncellenir
      revalidatePath(`/platform/organizasyonlar/${orgId}`);
    }
  }, 'Davet e-postası, e-posta sağlayıcısı tarafından kabul edildi. Önceki davet bağlantıları artık geçersiz.');
}

/** Bekleyen sahip davetini iptal eder (bağlantı geçersiz olur; hesap ve organizasyon silinmez) */
export async function revokeOwnerInvitationAction(orgId: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const session = await requireSuperAdmin();
    if (!isUuid(orgId)) throw new ActionError('Ofis bulunamadı.');
    await revokeOwnerInvitation(session, orgId);
    revalidatePath(`/platform/organizasyonlar/${orgId}`);
    return null;
  }, 'Davet iptal edildi. Bağlantı artık çalışmaz.');
}

/**
 * "Gerçek ofis" işaretini koyar / kaldırır: demo ortamında şerit yalnız bu ofiste kapanır (platform/tenant/real-office.ts).
 * Yalnız süper yönetici ve iki adımlı doğrulanmış (aal2) oturum; `confirmation` ofisin kısa adıdır. Aynı denetimler ve kısa ad
 * karşılaştırması veritabanındadır; kurgusal ofis (org.demo açık) değiştirilmez.
 */
export async function setOrganizationRealOffice(orgId: string, confirmation: string, real: boolean): Promise<ActionResult<null>> {
  return runAction(async () => {
    const session = await requireSuperAdmin();
    if (session.mfa.aal !== 'aal2') throw new ForbiddenError(PLAN_AAL2_REQUIRED);
    if (!isUuid(orgId)) throw new ActionError('Ofis bulunamadı.');
    const { error } = await session.supabase.rpc('platform_set_real_office', { p_org: orgId, p_slug: z.string().max(200).parse(confirmation).trim(), p_real: z.boolean().parse(real) });
    if (error?.code === 'PGRST202') throw new ActionError('Bu düğme henüz kullanılamıyor: veritabanı güncellemesi uygulanmamış. Hiçbir şey değişmedi.');
    if (error?.message === 'confirmation_required') throw new ActionError('Kısa ad eşleşmiyor. Hiçbir şey değişmedi.', 'confirmation_required');
    if (error?.message === 'fictional_office') throw new ActionError('Bu ofis kurgusal: gerçek ofis diye işaretlenemez. Hiçbir şey değişmedi.', 'fictional_office');
    assertNoDbError(error);
    refreshTenants(orgId);
    return null;
  }, real ? 'Ofis gerçek ofis olarak işaretli; demo şeridi bu ofiste kapalı.' : 'İşaret kaldırıldı; demo şeridi bu ofiste yeniden görünür.');
}

export async function setOrganizationStatus(orgId: string, status: 'active' | 'suspended' | 'cancelled'): Promise<ActionResult<null>> {
  return runAction(async () => {
    const session = await requireSuperAdmin();
    if (!isUuid(orgId)) throw new ActionError('Ofis bulunamadı.');
    const next = z.enum(['active', 'suspended', 'cancelled']).parse(status);
    const { error } = await session.supabase.rpc('platform_set_org_status', { p_org: orgId, p_status: next });
    assertNoDbError(error);
    refreshTenants(orgId);
    return null;
  }, 'Ofis durumu güncellendi.');
}

/**
 * "Yalnız site ve ilan" kipini açar / kapatır. Ofiste müşteri, talep, randevu, sunum gibi kayıt varsa veritabanı açmaz ve sayıları
 * döndürür; hiçbir kayıt silinmez. Site önbelleği hemen yenilenir (form ↔ telefon düğmesi).
 */
export async function setOrganizationSiteOnly(orgId: string, enabled: boolean): Promise<ActionResult<null>> {
  return runAction(async () => {
    const session = await requireSuperAdmin();
    if (!isUuid(orgId)) throw new ActionError('Ofis bulunamadı.');
    const { error } = await session.supabase.rpc('platform_set_site_only', { p_org: orgId, p_enabled: z.boolean().parse(enabled) });
    if (error?.code === 'PGRST202') throw new ActionError('Bu kip henüz kullanılamıyor: veritabanı güncellemesi uygulanmamış. Hiçbir şey değişmedi.');
    if (error?.message === 'site_only_has_records') {
      const found = siteOnlyRecordSummary(error.details);
      throw new ActionError(`Kip açılmadı: ofiste kayıt var${found ? ` (${found})` : ''}. Hiçbir kayıt silinmedi ya da değiştirilmedi.`, 'has_records');
    }
    assertNoDbError(error);
    refreshTenants(orgId);
    return null;
  }, enabled ? 'Ofis yalnız site ve ilan kipine alındı.' : 'Kip kapatıldı; müşteri bölümleri ve formlar yeniden açık.');
}

/** Güncel abonelik (süper yönetici subscriptions tablosunu doğrudan okuyamaz) */
async function currentSubscription(session: Awaited<ReturnType<typeof requireSuperAdmin>>, orgId: string) {
  const org = (await listPlatformOrgs(session)).find((o) => o.id === orgId);
  if (!org) throw new ActionError('Ofis bulunamadı.', 'not_found');
  return { planId: org.plan_id ?? null, status: org.subscription_status ?? null, trialEndsAt: org.trial_ends_at ?? null, renewalAt: org.renewal_at ?? null };
}

/**
 * Plan ve abonelik durumu (yalnız süper admin, iki adımlı doğrulanmış (aal2) oturum; MFA zorunluluğu kapalı olsa bile).
 * "Aktif" atamada dönem sonu ZORUNLU (bekleyen migration ST): dönem sonu olmayan aktif abonelik veritabanında süresiz tam hak
 * sayılır. Dönemi ileri alan atama ücretsiz / havale seçimi (`payment`) ister. Süreyi kısaltan / baştan başlatan atama `confirmed` ister. Süren denemede paket değişikliği bitişi korur; `seenTrial` ekranda
 * görünen denemedir, arada değişmişse hiçbir şey yazılmaz. Gövde ve hata eşlemesi: modules/billing/plan-assign.ts (birim testi sahte istemciyle). Sınır veritabanında da denetlenir.
 */
export async function setOrganizationPlan(
  orgId: string,
  plan: string,
  status: string,
  renewalDay?: string | null,
  confirmed?: boolean,
  seenTrial?: { plan: string; endsAt: string } | null,
  payment?: ExtensionPaymentInput | null,
): Promise<ActionResult<PlanAssignOutcome>> {
  const res = await runAction(async () => {
    const session = await requireSuperAdmin();
    const seen = z.object({ plan: z.string().max(40), endsAt: z.string().max(40) }).nullish().parse(seenTrial);
    const readCurrent = () => currentSubscription(session, orgId);
    const outcome = await assignOrganizationPlan(session, { orgId, plan, status, renewalDay, confirmed: confirmed === true, seenTrial: seen, payment, readCurrent });
    refreshTenants(orgId);
    return outcome;
  }, 'Plan güncellendi.');
  return res.ok && res.data.result === 'unchanged' ? { ...res, message: 'Değişiklik yok: ofis zaten bu pakette denemede.' } : res;
}

/**
 * PILOT · güncel deneme aboneliğinin bitiş tarihini belirler (bekleyen migration H; plan/durum/limit değişmez).
 * Tarih yerel gün olarak gelir (YYYY-MM-DD) ve o günün sonu (İstanbul, UTC+3) olarak kaydedilir. Sınır veritabanında. Bitiş ileri
 * alınıyorsa ücretsiz / havale seçimi zorunludur. Gövde: modules/billing/plan-assign.ts.
 */
export async function setOrganizationTrialEnd(orgId: string, day: string, payment?: ExtensionPaymentInput | null): Promise<ActionResult<null>> {
  return runAction(async () => {
    const session = await requireSuperAdmin();
    if (!isUuid(orgId)) throw new ActionError('Ofis bulunamadı.');
    await setTrialEnd(session, { orgId, day, payment, readCurrent: () => currentSubscription(session, orgId) });
    refreshTenants(orgId);
    return null;
  }, 'Deneme (pilot) bitiş tarihi güncellendi.');
}

/**
 * Özel alan adı (P0.5) — KARAY tarafı. Aynı yaşam döngüsü ofis paneliyle ortaktır
 * (modules/domains/service): ekle (bekliyor) → TXT doğrulama → bağlantı → birincil / kaldır.
 * Süper admin ek olarak bağlantıyı (barındırmada kontrol ettikten sonra) elle onaylayabilir.
 * Organizasyon kimliği yalnızca hangi ofis için işlem yapıldığını seçer; yetki sunucuda ve
 * veritabanında doğrulanır.
 */
async function platformDomainActor(orgId: string) {
  const session = await requireSuperAdmin();
  if (!isUuid(orgId)) throw new ActionError('Ofis bulunamadı.');
  return { userId: session.user.id, platform: true };
}

export async function addDomain(orgId: string, hostname: string): Promise<ActionResult<{ id: string; hostname: string }>> {
  return runAction(async () => {
    const actor = await platformDomainActor(orgId);
    const added = await domains.addDomain(actor, orgId, hostname);
    revalidatePath('/platform', 'layout');
    return added;
  }, 'Alan adı eklendi. Doğrulama için gösterilen TXT kaydını alan adı sağlayıcısında tanımlayın.');
}

export async function verifyDomainAction(orgId: string, domainId: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await platformDomainActor(orgId);
    if (!isUuid(domainId)) throw new ActionError('Alan adı bulunamadı.');
    await domains.verifyDomain(actor, orgId, domainId);
    revalidatePath('/platform', 'layout');
    return null;
  }, 'Alan adının sahipliği doğrulandı.');
}

export async function connectDomainAction(orgId: string, domainId: string, manual?: boolean): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await platformDomainActor(orgId);
    if (!isUuid(domainId)) throw new ActionError('Alan adı bulunamadı.');
    await domains.connectDomain(actor, orgId, domainId, { manual: manual === true });
    revalidatePath('/platform', 'layout');
    return null;
  }, 'Alan adı aktif; site bu adreste açılır.');
}

export async function rotateDomainVerificationAction(orgId: string, domainId: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await platformDomainActor(orgId);
    if (!isUuid(domainId)) throw new ActionError('Alan adı bulunamadı.');
    await domains.rotateVerification(actor, orgId, domainId);
    revalidatePath('/platform', 'layout');
    return null;
  }, 'Yeni doğrulama kodu oluşturuldu; önceki kod artık geçersiz.');
}

export async function setPrimaryDomainAction(orgId: string, domainId: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await platformDomainActor(orgId);
    if (!isUuid(domainId)) throw new ActionError('Alan adı bulunamadı.');
    await domains.setPrimaryDomain(actor, orgId, domainId);
    revalidatePath('/platform', 'layout');
    return null;
  }, 'Birincil alan adı güncellendi.');
}

export async function connectDomainManualAction(orgId: string, domainId: string): Promise<ActionResult<null>> {
  return connectDomainAction(orgId, domainId, true);
}

export async function removeDomainAction(orgId: string, domainId: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await platformDomainActor(orgId);
    if (!isUuid(domainId)) throw new ActionError('Alan adı bulunamadı.');
    await domains.removeDomain(actor, orgId, domainId);
    revalidatePath('/platform', 'layout');
    return null;
  }, 'Alan adı kaldırıldı.');
}

const limit = z
  .union([z.number(), z.string()])
  .transform((v) => (v === '' || v === null ? null : Number(v)))
  .refine((v) => v === null || (Number.isInteger(v) && v > 0 && v <= 1_000_000), { error: 'Pozitif bir tam sayı girin veya sınırsız için boş bırakın.' });

const planSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_]{1,30}$/),
  name: z
    .string()
    .trim()
    .transform((v) => v.replace(/[<>]/g, ''))
    .pipe(z.string().min(2, { error: 'Plan adı en az 2 karakter olmalıdır.' }).max(60)),
  max_users: limit,
  max_properties: limit,
  max_storage_mb: limit,
  crm: z.boolean(),
  analytics: z.boolean(),
  pdf: z.boolean(),
  custom_domain: z.boolean(),
  price: z
    .union([z.number(), z.string()])
    .transform((v) => (v === '' || v === null ? null : Number(v)))
    .refine((v) => v === null || (Number.isFinite(v) && v >= 0 && v < 10_000_000), { error: 'Geçerli bir fiyat girin.' }),
});

export type PlanInput = z.input<typeof planSchema>;

export async function updatePlan(raw: PlanInput): Promise<ActionResult<null>> {
  return runAction(async () => {
    const session = await requireSuperAdmin();
    const p = planSchema.parse(raw);
    // Paket matrisi yürürlükteyse eski sütunlar formdan değil matristen yazılır: alan adı izni ve randevu formu onları okur
    const matrix = await getPlanMatrix(session);
    // Matriste satırı olmayan planın özelliği yoktur; form değerine dönülmez
    const keys = matrix && (matrix.get(p.id) ?? []);
    const flags = keys ? legacyFlagsFromMatrix(keys) : { crm: p.crm, analytics: p.analytics, pdf: p.pdf, customDomain: p.custom_domain };
    // Tüm parametreler gönderilir (boş olanlar null): PostgREST imza eşleşmesi için gerekli
    const { error } = await session.supabase.rpc('platform_update_plan', {
      p_id: p.id,
      p_name: p.name,
      p_max_users: p.max_users as number,
      p_max_properties: p.max_properties as number,
      p_max_storage_mb: p.max_storage_mb as number,
      p_crm: flags.crm,
      p_analytics: flags.analytics,
      p_pdf: flags.pdf,
      p_custom_domain: flags.customDomain,
      p_price: p.price as number,
    });
    assertNoDbError(error);
    refreshTenants();
    return null;
  }, 'Plan kaydedildi.');
}
