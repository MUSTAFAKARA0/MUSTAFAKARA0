'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { T } from '@/i18n/cekirdek';
import { MUSTERI_EYLEM } from '@/i18n/tr/panel/musteri-eylem';
import { isUuid } from '@/lib/utils';
import { AGENT_SCOPES, CONTACT_KINDS, CUSTOMER_TYPES, LIFECYCLE_STAGES, PREFERRED_CONTACTS, PURGE_CONFIRMATION } from '@/modules/crm/constants';
import { emailField, phoneField } from '@/modules/crm/validation';
import { ActionError, assertNoDbError, NotFoundError, runAction, type ActionResult } from '@/platform/actions';
import { panelT } from '@/platform/auth/panel-dili';
import { requireFeatureKey, requirePermission, type OrgContext } from '@/platform/auth/session';

/**
 * P2-A · Müşteri yönetimi sunucu eylemleri. İnce sarmalayıcılar: yetki, paket ve görünürlük kuralının son sözü VERİTABANINDA
 * (RLS, aa0/aa1/aa2 korumaları, tanımlayıcı RPC'ler). Buradaki denetimler arayüzün erken reddi içindir.
 *
 * İşlem sınıfları (P2-0 abonelik matrisi):
 *   create  — ek iletişim, etiket, havuzdan üstlenme, birleştirme         → kısıtlıda kapalı (veritabanı reddeder)
 *   edit    — profil alanları                                           → kısıtlıda düzenleme kilidiyle kapalı
 *   allowed — arşiv, atama/devir, anonimleştirme, kalıcı silme, dışa aktarma → her aşamada açık
 */

/** Şemalar fabrikadır: iletiler `t`nin dilindedir */
type EylemT = T<typeof MUSTERI_EYLEM.tr>;

const clean = (v: string) => v.replace(/[<>]/g, '').trim();

function refreshCustomer(id?: string) {
  revalidatePath('/admin/musteriler');
  if (id) revalidatePath(`/admin/musteriler/${id}`);
}

async function loadCustomer(ctx: OrgContext, id: string, { includeDeleted = false } = {}) {
  if (!isUuid(id)) throw new NotFoundError();
  let q = ctx.supabase.from('customers').select('id, organization_id, assigned_to').eq('id', id);
  if (!includeDeleted) q = q.is('deleted_at', null);
  const { data, error } = await q.maybeSingle();
  assertNoDbError(error);
  // Etkin ofis dışındaki kayıt (çok ofisli kullanıcı) reddedilir; veritabanı yetkiyi kaydın kendi ofisine göre ayrıca denetler
  if (!data || data.organization_id !== ctx.org.id) throw new NotFoundError();
  return data;
}

// -----------------------------------------------------------------------------
// Profil (edit)
// -----------------------------------------------------------------------------
const profileSchema = (t: EylemT) => z.object({
  lifecycle_stage: z.enum(LIFECYCLE_STAGES),
  customer_type: z.enum(CUSTOMER_TYPES).nullable(),
  preferred_contact: z.enum(PREFERRED_CONTACTS).nullable(),
  area: z
    .string()
    .max(120, { error: t('bolgeUzun') })
    .transform((v) => (clean(v) === '' ? null : clean(v)))
    .nullable(),
});

export async function updateCustomerProfile(id: string, input: z.input<ReturnType<typeof profileSchema>>): Promise<ActionResult<null>> {
  const t = await panelT(MUSTERI_EYLEM);
  return runAction(async () => {
    const ctx = await requirePermission('leads.update');
    requireFeatureKey(ctx, 'crm.customers');
    await loadCustomer(ctx, id);
    const data = profileSchema(t).parse(input);
    const { error } = await ctx.supabase.from('customers').update(data).eq('id', id).select('id').single();
    assertNoDbError(error);
    refreshCustomer(id);
    return null;
  }, t('profilTamam'));
}

// -----------------------------------------------------------------------------
// Atama ve arşiv (allowed)
// -----------------------------------------------------------------------------
export async function assignCustomer(id: string, userId: string | null): Promise<ActionResult<null>> {
  const t = await panelT(MUSTERI_EYLEM);
  return runAction(async () => {
    const ctx = await requirePermission('leads.update');
    const current = await loadCustomer(ctx, id);
    if (userId !== null && !isUuid(userId)) throw new ActionError(t('gecersizKullanici'));
    // Danışman ('own'/'own_pool') atamayı değiştiremez: veritabanı assignment_forbidden ile reddeder
    // Ekranın okuduğu sorumlu hâlâ geçerliyse uygulanır: arada başka bir değişiklik olduysa eski istek onu ezmez
    // P2-F: müşteri + açık talepler + bekleyen randevular TEK veritabanı işleminde (crm_assign_customer, çağıran yetkisiyle;
    // RLS, rol, üyelik, abonelik ve devir kaydı kuralları aynen geçerli). Biri başarısız olursa hiçbiri kalmaz.
    const rpc = await ctx.supabase.rpc('crm_assign_customer', { p_customer: id, p_expected: current.assigned_to, p_assignee: userId });
    if (!rpc.error) {
      refreshCustomer(id);
      return null;
    }
    if (/assignment_conflict/.test(rpc.error.message)) {
      throw new ActionError(t('sorumluCakisma'), 'conflict');
    }
    // Yalnız fonksiyonun KENDİSİ yoksa (PostgREST PGRST202: bekleyen dosyası uygulanmamış eski şema) önceki üç adımlı yol.
    // Fonksiyonun içinden gelen her hata (42883 dahil) olduğu gibi döner: tek işlem güvencesi sessizce düşmez.
    if (!(rpc.error.code === 'PGRST202' && /crm_assign_customer/.test(rpc.error.message))) assertNoDbError(rpc.error);
    const cur = ctx.supabase.from('customers').update({ assigned_to: userId }).eq('id', id);
    const { data: changed, error } = await (current.assigned_to ? cur.eq('assigned_to', current.assigned_to) : cur.is('assigned_to', null)).select('id');
    assertNoDbError(error);
    if ((changed ?? []).length === 0) throw new ActionError(t('sorumluCakisma'), 'conflict');
    // Önceki sorumlunun bu müşterideki AÇIK talep ve bekleyen randevuları da yeni sorumluya geçer: eski danışman müşteriye
    // açık kayıt üzerinden erişmeye devam etmez (kapanmış geçmiş kayıtlar müşteriyi göstermez)
    if (current.assigned_to && current.assigned_to !== userId) {
      const [leads, appts] = await Promise.all([
        ctx.supabase.from('leads').update({ assigned_to: userId }).eq('customer_id', id).eq('assigned_to', current.assigned_to).is('deleted_at', null).not('status', 'in', '(closed,cancelled)'),
        ctx.supabase.from('appointments').update({ assigned_to: userId }).eq('customer_id', id).eq('assigned_to', current.assigned_to).in('status', ['requested', 'confirmed']),
      ]);
      assertNoDbError(leads.error);
      assertNoDbError(appts.error);
    }
    refreshCustomer(id);
    return null;
  }, t(userId ? 'atandi' : 'havuzaAlindi'));
}

export async function setCustomerArchived(id: string, archived: boolean): Promise<ActionResult<null>> {
  const t = await panelT(MUSTERI_EYLEM);
  return runAction(async () => {
    const ctx = await requirePermission('leads.update');
    await loadCustomer(ctx, id);
    const { error } = await ctx.supabase
      .from('customers')
      .update({ archived_at: archived ? new Date().toISOString() : null })
      .eq('id', id)
      .select('id')
      .single();
    assertNoDbError(error);
    refreshCustomer(id);
    return null;
  }, t(archived ? 'arsivlendi' : 'arsivdenCikti'));
}

// -----------------------------------------------------------------------------
// Ek iletişim ve etiket (create)
// -----------------------------------------------------------------------------
const contactSchema = (t: EylemT) => z
  .object({
    kind: z.enum(CONTACT_KINDS),
    value: z.string().trim().min(3, { error: t('iletisimKisa') }).max(160),
    label: z
      .string()
      .max(40, { error: t('aciklamaUzun') })
      .transform((v) => (clean(v) === '' ? null : clean(v)))
      .nullable()
      .optional(),
  })
  .transform((v, issue) => {
    const parsed = (v.kind === 'email' ? emailField : phoneField).safeParse(v.value);
    if (!parsed.success || !parsed.data) {
      issue.addIssue({ code: 'custom', message: t(v.kind === 'email' ? 'epostaGecersiz' : 'telefonGecersiz'), path: ['value'] });
      return z.NEVER;
    }
    return { ...v, value: parsed.data };
  });

export async function addCustomerContact(customerId: string, input: z.input<ReturnType<typeof contactSchema>>): Promise<ActionResult<null>> {
  const t = await panelT(MUSTERI_EYLEM);
  return runAction(async () => {
    const ctx = await requirePermission('leads.update');
    requireFeatureKey(ctx, 'crm.customers');
    await loadCustomer(ctx, customerId);
    const data = contactSchema(t).parse(input);
    const { error } = await ctx.supabase.from('customer_contacts').insert({ customer_id: customerId, kind: data.kind, value: data.value, label: data.label ?? null });
    if (error?.code === '23505') throw new ActionError(t('iletisimKayitli'));
    assertNoDbError(error);
    refreshCustomer(customerId);
    return null;
  }, t('iletisimEklendi'));
}

export async function removeCustomerContact(customerId: string, contactId: string): Promise<ActionResult<null>> {
  const t = await panelT(MUSTERI_EYLEM);
  return runAction(async () => {
    const ctx = await requirePermission('leads.update');
    if (!isUuid(contactId)) throw new NotFoundError();
    const { data, error } = await ctx.supabase.from('customer_contacts').delete().eq('id', contactId).eq('customer_id', customerId).select('id');
    assertNoDbError(error);
    if (!data?.length) throw new NotFoundError();
    refreshCustomer(customerId);
    return null;
  }, t('iletisimKaldirildi'));
}

const tagName = (t: EylemT) => z
  .string()
  .transform((v) => clean(v).replace(/\s+/g, ' '))
  .pipe(z.string().min(1, { error: t('etiketBos') }).max(40, { error: t('etiketUzun') }));

export async function addCustomerTag(customerId: string, name: string): Promise<ActionResult<null>> {
  const t = await panelT(MUSTERI_EYLEM);
  return runAction(async () => {
    const ctx = await requirePermission('leads.update');
    requireFeatureKey(ctx, 'crm.customers');
    await loadCustomer(ctx, customerId);
    const label = tagName(t).parse(name);
    // LIKE joker karakterleri (% _ \) kaçışlanır: "a_" adı başka etiketlerle eşleşmez
    const pattern = label.replace(/[\\%_]/g, (c) => `\\${c}`);
    const { data: existing } = await ctx.supabase.from('customer_tags').select('id, name').eq('organization_id', ctx.org.id).ilike('name', pattern).limit(5);
    let tagId = (existing ?? []).find((x) => x.name.toLocaleLowerCase('tr') === label.toLocaleLowerCase('tr'))?.id;
    if (!tagId) {
      const created = await ctx.supabase.from('customer_tags').insert({ organization_id: ctx.org.id, name: label }).select('id').single();
      if (created.error?.code === '23505') {
        const again = await ctx.supabase.from('customer_tags').select('id, name').eq('organization_id', ctx.org.id).ilike('name', pattern).limit(5);
        tagId = (again.data ?? []).find((x) => x.name.toLocaleLowerCase('tr') === label.toLocaleLowerCase('tr'))?.id;
      } else {
        assertNoDbError(created.error);
        tagId = created.data?.id;
      }
    }
    if (!tagId) throw new ActionError(t('etiketOlmadi'));
    const { error } = await ctx.supabase.from('customer_tag_links').insert({ customer_id: customerId, tag_id: tagId });
    if (error?.code === '23505') return null;
    assertNoDbError(error);
    refreshCustomer(customerId);
    return null;
  }, t('etiketEklendi'));
}

export async function removeCustomerTag(customerId: string, tagId: string): Promise<ActionResult<null>> {
  const t = await panelT(MUSTERI_EYLEM);
  return runAction(async () => {
    const ctx = await requirePermission('leads.update');
    if (!isUuid(tagId) || !isUuid(customerId)) throw new NotFoundError();
    const { error } = await ctx.supabase.from('customer_tag_links').delete().eq('customer_id', customerId).eq('tag_id', tagId);
    assertNoDbError(error);
    refreshCustomer(customerId);
    return null;
  }, t('etiketKaldirildi'));
}

// -----------------------------------------------------------------------------
// Birleştirme (create sınıfı: kısıtlıda kapalı) — yalnız leads.delete
// -----------------------------------------------------------------------------
export async function mergeCustomers(keepId: string, mergeId: string): Promise<ActionResult<{ keep: string }>> {
  const t = await panelT(MUSTERI_EYLEM);
  return runAction(async () => {
    const ctx = await requirePermission('leads.delete');
    if (!isUuid(keepId) || !isUuid(mergeId) || keepId === mergeId) throw new ActionError(t('birlestirmeGecersiz'));
    await loadCustomer(ctx, keepId);
    await loadCustomer(ctx, mergeId);
    const { error } = await ctx.supabase.rpc('crm_merge_customers', { p_keep: keepId, p_merge: mergeId });
    assertNoDbError(error);
    refreshCustomer(keepId);
    revalidatePath(`/admin/musteriler/${mergeId}`);
    return { keep: keepId };
  }, t('birlestirildi'));
}

// -----------------------------------------------------------------------------
// Kişisel veri (allowed: her aşamada ve her pakette)
// -----------------------------------------------------------------------------
export async function anonymizeCustomer(id: string): Promise<ActionResult<null>> {
  const t = await panelT(MUSTERI_EYLEM);
  return runAction(async () => {
    const ctx = await requirePermission('leads.delete');
    await loadCustomer(ctx, id, { includeDeleted: true });
    const { error } = await ctx.supabase.rpc('crm_anonymize_customer', { p_customer: id });
    assertNoDbError(error);
    refreshCustomer(id);
    return null;
  }, t('anonimlesti'));
}

export async function purgeCustomer(id: string, confirmation: string): Promise<ActionResult<null>> {
  const t = await panelT(MUSTERI_EYLEM);
  return runAction(async () => {
    const ctx = await requirePermission('leads.delete');
    if (ctx.role !== 'owner') throw new ActionError(t('yalnizSahip'));
    await loadCustomer(ctx, id, { includeDeleted: true });
    if (confirmation.trim() !== PURGE_CONFIRMATION) throw new ActionError(t('onayYazin', { metin: PURGE_CONFIRMATION }));
    const { error } = await ctx.supabase.rpc('crm_purge_customer', { p_customer: id, p_confirm: PURGE_CONFIRMATION });
    assertNoDbError(error);
    revalidatePath('/admin/musteriler');
    return null;
  }, t('kaliciSilindi'));
}

// -----------------------------------------------------------------------------
// Havuz ve devir
// -----------------------------------------------------------------------------
export async function claimLead(leadId: string): Promise<ActionResult<null>> {
  const t = await panelT(MUSTERI_EYLEM);
  return runAction(async () => {
    const ctx = await requirePermission('leads.update');
    if (!isUuid(leadId)) throw new NotFoundError();
    const { error } = await ctx.supabase.rpc('crm_claim_lead', { p_lead: leadId });
    assertNoDbError(error);
    revalidatePath('/admin/talepler');
    revalidatePath(`/admin/talepler/${leadId}`);
    return null;
  }, t('talepAlindi'));
}

const transferSchema = z.object({
  from: z.uuid(),
  to: z.uuid().nullable(),
  includeClosed: z.boolean().default(true),
});

export async function transferOwnership(input: z.input<typeof transferSchema>): Promise<ActionResult<{ customers: number; leads: number; appointments: number }>> {
  const t = await panelT(MUSTERI_EYLEM);
  return runAction(async () => {
    const ctx = await requirePermission('users.manage');
    const data = transferSchema.parse(input);
    if (data.from === data.to) throw new ActionError(t('devirAyni'));
    const { data: res, error } = await ctx.supabase.rpc('crm_transfer_ownership', {
      p_org: ctx.org.id,
      p_from: data.from,
      p_to: data.to,
      p_include_closed: data.includeClosed,
    });
    assertNoDbError(error);
    const counts = (res ?? {}) as { customers?: number; leads?: number; appointments?: number };
    revalidatePath('/admin/kullanicilar');
    revalidatePath('/admin/musteriler');
    revalidatePath('/admin/talepler');
    return { customers: counts.customers ?? 0, leads: counts.leads ?? 0, appointments: counts.appointments ?? 0 };
  }, t('devredildi'));
}

// -----------------------------------------------------------------------------
// Görünürlük ayarı (settings.manage)
// -----------------------------------------------------------------------------
export async function setAgentScope(scope: (typeof AGENT_SCOPES)[number]): Promise<ActionResult<null>> {
  const t = await panelT(MUSTERI_EYLEM);
  return runAction(async () => {
    const ctx = await requirePermission('settings.manage');
    const value = z.enum(AGENT_SCOPES).parse(scope);
    const { data, error } = await ctx.supabase.from('crm_settings').update({ agent_scope: value }).eq('organization_id', ctx.org.id).select('agent_scope');
    assertNoDbError(error);
    if (!data?.length) throw new ActionError(t('ayarOlmadi'));
    // Denetim kaydı veritabanında (crm_settings_stamp: crm.scope_changed, önceki ve yeni değer)
    revalidatePath('/admin/ayarlar');
    revalidatePath('/admin/musteriler');
    return null;
  }, t('gorunurlukTamam'));
}
