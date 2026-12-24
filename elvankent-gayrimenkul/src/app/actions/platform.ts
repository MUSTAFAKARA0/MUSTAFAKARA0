'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { z } from 'zod';
import type { T } from '@/i18n/cekirdek';
import { ABONELIK_KURALI } from '@/i18n/tr/konsol/abonelik-kurali';
import { KONSOL_ISLEM } from '@/i18n/tr/konsol/konsol-islem';
import { OFIS_ISLEM } from '@/i18n/tr/konsol/ofis-islem';
import * as domains from '@/modules/domains/service';
import { cacheTags } from '@/lib/cache-tags';
import { isUuid } from '@/lib/utils';
import { ActionError, assertNoDbError, runAction, type ActionResult } from '@/platform/actions';
import { panelT } from '@/platform/auth/panel-dili';
import { requireSuperAdmin } from '@/platform/auth/session';
import type { CreateOrgInput } from '@/modules/platform/org-schema';
import { getPlanMatrix } from '@/modules/platform/queries';
import { legacyFlagsFromMatrix } from '@/platform/features/resolve';
import { provisionOrganization, type OwnerAccountState } from '@/modules/platform/provisioning';
import { revokeOwnerInvitation, sendInitialOwnerInvitation, sendOwnerInvitation, type InitialInvitation } from '@/modules/platform/invitations/service';
import { disabledFamilies } from '@/modules/platform/design-access';
import { assignOrganizationPlan, type PlanAssignOutcome } from '@/modules/billing/plan-assign';
import { listPlatformOrgs } from '@/modules/platform/queries';
import { getOrgSetup, reopenSetup } from '@/site-editor/setup';
import { DESIGN_FAMILIES } from '@/site-factory/families';

/**
 * Süper admin işlemleri. Yetki hem burada (requireSuperAdmin) hem de her
 * veritabanı fonksiyonunun içinde (assert_super_admin) doğrulanır.
 */

function refreshTenants(orgId?: string) {
  updateTag(cacheTags.tenants);
  if (orgId) updateTag(cacheTags.org(orgId));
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
    const t = await panelT(OFIS_ISLEM);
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
          warnings.push(t('tasarimlarKaydedilemedi'));
        }
      }
    } catch {
      warnings.push(t('kurulumOkunamadi'));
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
    if (!isUuid(orgId)) throw new ActionError((_, cevir) => cevir(KONSOL_ISLEM)('ofisYok'));
    const state = await reopenSetup(session.supabase, orgId);
    revalidatePath(`/platform/organizasyonlar/${orgId}`);
    return { state };
  }, (_, cevir) => cevir(KONSOL_ISLEM)('tasarimAcildi'));
}

/**
 * Sahip davetini gönderir / tekrar gönderir / iptal edilmişse yeniden açar (P0.4). İstemciden
 * yalnızca organizasyon kimliği gelir; e-posta, kullanıcı ve rol veritabanında belirlenir.
 */
export async function sendOwnerInvitationAction(orgId: string): Promise<ActionResult<{ email: string; expiresAt: string }>> {
  const t = await panelT(OFIS_ISLEM);
  return runAction(async () => {
    const session = await requireSuperAdmin();
    if (!isUuid(orgId)) throw new ActionError(t('ofisYok'));
    try {
      return await sendOwnerInvitation(session, orgId);
    } finally {
      // E-posta gidemese de davet yenilenmiştir: durum ve gönderim zamanı ekranda güncellenir
      revalidatePath(`/platform/organizasyonlar/${orgId}`);
    }
  }, t('davetKabul'));
}

/** Bekleyen sahip davetini iptal eder (bağlantı geçersiz olur; hesap ve organizasyon silinmez) */
export async function revokeOwnerInvitationAction(orgId: string): Promise<ActionResult<null>> {
  const t = await panelT(OFIS_ISLEM);
  return runAction(async () => {
    const session = await requireSuperAdmin();
    if (!isUuid(orgId)) throw new ActionError(t('ofisYok'));
    await revokeOwnerInvitation(session, orgId);
    revalidatePath(`/platform/organizasyonlar/${orgId}`);
    return null;
  }, t('davetIptal'));
}

export async function setOrganizationStatus(orgId: string, status: 'active' | 'suspended' | 'cancelled'): Promise<ActionResult<null>> {
  return runAction(async () => {
    const session = await requireSuperAdmin();
    if (!isUuid(orgId)) throw new ActionError((_, cevir) => cevir(KONSOL_ISLEM)('ofisYok'));
    const next = z.enum(['active', 'suspended', 'cancelled']).parse(status);
    const { error } = await session.supabase.rpc('platform_set_org_status', { p_org: orgId, p_status: next });
    assertNoDbError(error);
    refreshTenants(orgId);
    return null;
  }, (_, cevir) => cevir(KONSOL_ISLEM)('ofisDurumu'));
}

/**
 * Plan ve abonelik durumu (yalnız süper admin, iki adımlı doğrulanmış (aal2) oturum; MFA zorunluluğu kapalı olsa bile).
 * "Aktif" atamada dönem sonu ZORUNLU (bekleyen migration ST): dönem sonu olmayan aktif abonelik veritabanında süresiz tam hak
 * sayılır. Süreyi kısaltan / baştan başlatan atama `confirmed` ister. Süren denemede paket değişikliği bitişi korur; `seenTrial` ekranda
 * görünen denemedir, arada değişmişse hiçbir şey yazılmaz. Gövde ve hata eşlemesi: modules/billing/plan-assign.ts (birim testi sahte istemciyle). Sınır veritabanında da denetlenir.
 */
export async function setOrganizationPlan(
  orgId: string,
  plan: string,
  status: string,
  renewalDay?: string | null,
  confirmed?: boolean,
  seenTrial?: { plan: string; endsAt: string } | null,
): Promise<ActionResult<PlanAssignOutcome>> {
  const res = await runAction(async () => {
    const session = await requireSuperAdmin();
    const seen = z.object({ plan: z.string().max(40), endsAt: z.string().max(40) }).nullish().parse(seenTrial);
    const readCurrent = async () => {
      const org = (await listPlatformOrgs(session)).find((o) => o.id === orgId);
      if (!org) throw new ActionError((_, cevir) => cevir(KONSOL_ISLEM)('ofisYok'), 'not_found');
      return { planId: org.plan_id ?? null, status: org.subscription_status ?? null, trialEndsAt: org.trial_ends_at ?? null, renewalAt: org.renewal_at ?? null };
    };
    const outcome = await assignOrganizationPlan(session, { orgId, plan, status, renewalDay, confirmed: confirmed === true, seenTrial: seen, readCurrent });
    refreshTenants(orgId);
    return outcome;
  }, (_, cevir) => cevir(ABONELIK_KURALI)('planGuncellendi'));
  return res.ok && res.data.result === 'unchanged' ? { ...res, message: (await panelT(ABONELIK_KURALI))('planAyni') } : res;
}

/**
 * PILOT · güncel deneme aboneliğinin bitiş tarihini belirler (bekleyen migration H; plan/durum/limit değişmez).
 * Tarih yerel gün olarak gelir (YYYY-MM-DD) ve o günün sonu (İstanbul, UTC+3) olarak kaydedilir. Sınır veritabanında.
 */
export async function setOrganizationTrialEnd(orgId: string, day: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const session = await requireSuperAdmin();
    if (!isUuid(orgId)) throw new ActionError((_, cevir) => cevir(KONSOL_ISLEM)('ofisYok'));
    const t = await panelT(KONSOL_ISLEM);
    const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: t('tarihSec') }).parse(day);
    const endsAt = new Date(`${date}T23:59:59+03:00`);
    if (Number.isNaN(endsAt.getTime())) throw new ActionError((_, cevir) => cevir(KONSOL_ISLEM)('tarihSec'));
    const { error } = await session.supabase.rpc('platform_set_trial_end', { p_org: orgId, p_ends_at: endsAt.toISOString() });
    if (error?.message?.includes('invalid_trial_end')) throw new ActionError((_, cevir) => cevir(KONSOL_ISLEM)('denemeSinir'), 'invalid_trial_end');
    if (error?.message?.includes('no_trial_subscription')) throw new ActionError((_, cevir) => cevir(KONSOL_ISLEM)('denemeYok'), 'no_trial');
    if (error?.code === 'PGRST202') throw new ActionError((_, cevir) => cevir(KONSOL_ISLEM)('denemeKapali'), 'trial_end_unavailable');
    assertNoDbError(error);
    refreshTenants(orgId);
    return null;
  }, (_, cevir) => cevir(KONSOL_ISLEM)('denemeGuncellendi'));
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
  if (!isUuid(orgId)) throw new ActionError((_, cevir) => cevir(KONSOL_ISLEM)('ofisYok'));
  return { userId: session.user.id, platform: true };
}

export async function addDomain(orgId: string, hostname: string): Promise<ActionResult<{ id: string; hostname: string }>> {
  return runAction(async () => {
    const actor = await platformDomainActor(orgId);
    const added = await domains.addDomain(actor, orgId, hostname);
    revalidatePath('/platform', 'layout');
    return added;
  }, (_, cevir) => cevir(KONSOL_ISLEM)('alanEklendi'));
}

export async function verifyDomainAction(orgId: string, domainId: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await platformDomainActor(orgId);
    if (!isUuid(domainId)) throw new ActionError((_, cevir) => cevir(KONSOL_ISLEM)('alanYok'));
    await domains.verifyDomain(actor, orgId, domainId);
    revalidatePath('/platform', 'layout');
    return null;
  }, (_, cevir) => cevir(KONSOL_ISLEM)('alanDogrulandi'));
}

export async function connectDomainAction(orgId: string, domainId: string, manual?: boolean): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await platformDomainActor(orgId);
    if (!isUuid(domainId)) throw new ActionError((_, cevir) => cevir(KONSOL_ISLEM)('alanYok'));
    await domains.connectDomain(actor, orgId, domainId, { manual: manual === true });
    revalidatePath('/platform', 'layout');
    return null;
  }, (_, cevir) => cevir(KONSOL_ISLEM)('alanAktif'));
}

export async function rotateDomainVerificationAction(orgId: string, domainId: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await platformDomainActor(orgId);
    if (!isUuid(domainId)) throw new ActionError((_, cevir) => cevir(KONSOL_ISLEM)('alanYok'));
    await domains.rotateVerification(actor, orgId, domainId);
    revalidatePath('/platform', 'layout');
    return null;
  }, (_, cevir) => cevir(KONSOL_ISLEM)('alanKod'));
}

export async function setPrimaryDomainAction(orgId: string, domainId: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await platformDomainActor(orgId);
    if (!isUuid(domainId)) throw new ActionError((_, cevir) => cevir(KONSOL_ISLEM)('alanYok'));
    await domains.setPrimaryDomain(actor, orgId, domainId);
    revalidatePath('/platform', 'layout');
    return null;
  }, (_, cevir) => cevir(KONSOL_ISLEM)('alanBirincil'));
}

export async function connectDomainManualAction(orgId: string, domainId: string): Promise<ActionResult<null>> {
  return connectDomainAction(orgId, domainId, true);
}

export async function removeDomainAction(orgId: string, domainId: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await platformDomainActor(orgId);
    if (!isUuid(domainId)) throw new ActionError((_, cevir) => cevir(KONSOL_ISLEM)('alanYok'));
    await domains.removeDomain(actor, orgId, domainId);
    revalidatePath('/platform', 'layout');
    return null;
  }, (_, cevir) => cevir(KONSOL_ISLEM)('alanKaldirildi'));
}

type IslemT = T<typeof KONSOL_ISLEM.tr>;
const limit = (t: IslemT) => z
  .union([z.number(), z.string()])
  .transform((v) => (v === '' || v === null ? null : Number(v)))
  .refine((v) => v === null || (Number.isInteger(v) && v > 0 && v <= 1_000_000), { error: t('plan.sinir') });

const planSchema = (t: IslemT) => z.object({
  id: z.string().regex(/^[a-z][a-z0-9_]{1,30}$/),
  name: z
    .string()
    .trim()
    .transform((v) => v.replace(/[<>]/g, ''))
    .pipe(z.string().min(2, { error: t('plan.ad') }).max(60)),
  max_users: limit(t),
  max_properties: limit(t),
  max_storage_mb: limit(t),
  crm: z.boolean(),
  analytics: z.boolean(),
  pdf: z.boolean(),
  custom_domain: z.boolean(),
  price: z
    .union([z.number(), z.string()])
    .transform((v) => (v === '' || v === null ? null : Number(v)))
    .refine((v) => v === null || (Number.isFinite(v) && v >= 0 && v < 10_000_000), { error: t('plan.fiyat') }),
});

export type PlanInput = z.input<ReturnType<typeof planSchema>>;

export async function updatePlan(raw: PlanInput): Promise<ActionResult<null>> {
  return runAction(async () => {
    const session = await requireSuperAdmin();
    const p = planSchema(await panelT(KONSOL_ISLEM)).parse(raw);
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
  }, (_, cevir) => cevir(KONSOL_ISLEM)('plan.kaydedildi'));
}
