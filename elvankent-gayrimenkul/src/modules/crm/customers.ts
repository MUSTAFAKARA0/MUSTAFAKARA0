import 'server-only';
import { cache } from 'react';
import { isUuid, one } from '@/lib/utils';
import { turkishMatch } from '@/lib/turkish-search';
import { readOrThrow } from '@/lib/supabase/read';
import type { OrgContext } from '@/platform/auth/session';
import type { Enums } from '@/types/supabase';
import { CRM_PAGE_SIZE, getMembers, type LeadSource, type LeadStatus, type Member } from './admin-queries';
import { isAgentScope, isCustomerType, isLifecycleStage, type AgentScope, type ContactKind, type CustomerType, type LifecycleStage } from './constants';
import { reportError } from '@/modules/monitoring/report';
import { REGION_EMBED, applyRegionFilter, classifyRegionError, istanbulToday, type RegionFilter } from './region-filter';

/**
 * P2-A · Müşteri yönetimi sorguları. Görünürlük (own / own_pool / all) VERİTABANINDA (RLS) uygulanır; buradaki sorgular yalnız
 * çağıranın oturumuyla (ctx.supabase) çalışır ve aynı kuralı arama, liste, ayrıntı ve dışa aktarmada otomatik olarak paylaşır.
 *
 * CM (supabase/pending/20261209000001_customer_management.sql) uygulanmamış veritabanında (eski şema) profil alanları yoktur:
 * `getCrmMode` bunu tek sorguyla saptar; sayfalar eski görünümle çalışır (davranış değişmez).
 */
type Rel<T> = T | T[] | null;

export interface CrmMode {
  /** CM uygulanmış mı (profil, etiket, ek iletişim, görünürlük ayarı) */
  available: boolean;
  scope: AgentScope;
  /** Çağıran ofisin bütün kayıtlarını görür mü (sahip / yönetici ya da 'all') */
  seesAll: boolean;
  /** Atamayı değiştirebilir mi (görünürlük 'all' ya da sahip / yönetici) */
  canAssign: boolean;
}

/** İstek başına bir kez (React cache): crm_settings satırı. Tablo yoksa eski kip. */
export const getCrmMode = cache(async (ctx: OrgContext): Promise<CrmMode> => {
  const { data, error } = await ctx.supabase.from('crm_settings').select('agent_scope').eq('organization_id', ctx.org.id).maybeSingle();
  const manager = ctx.role === 'owner' || ctx.role === 'admin';
  if (error) {
    // Eski şema (tablo yok): bugünkü davranış — herkes görür, atama serbest
    if (error.code === '42P01' || error.code === 'PGRST205' || error.code === 'PGRST204') {
      return { available: false, scope: 'all', seesAll: true, canAssign: true };
    }
    // Geçici hata: en dar kip (arayüz atama düğmesi göstermez; veritabanı ayrıca karar verir)
    return { available: true, scope: 'own', seesAll: manager, canAssign: manager };
  }
  const scope: AgentScope = isAgentScope(data?.agent_scope) ? data.agent_scope : 'own';
  // Görme ≠ devretme (AS): "Tümü" kapsamı danışmana yalnız görme hakkı verir; atama yalnız sahip / yöneticide (veritabanı da reddeder)
  return { available: true, scope, seesAll: manager || scope === 'all', canAssign: manager };
});

export interface CustomerListFilters {
  q?: string;
  page: number;
  stage?: LifecycleStage;
  tag?: string;
  assigned?: 'me' | 'none' | string;
  archived?: boolean;
  /** Bölge süzgeci: etkin arama kriterinde seçilen il / ilçe / mahalle (bkz. region-filter.ts) */
  region?: RegionFilter;
  /** Yalnız bu kimlikler (en çok bir sayfa; Talep Radar listesi). Diğer süzgeçler ve RLS aynen uygulanır */
  ids?: string[];
}

export interface CustomerListRow {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  source: LeadSource | null;
  createdAt: string;
  leads: number;
  stage: LifecycleStage | null;
  assignedTo: string | null;
  archived: boolean;
  anonymized: boolean;
  tags: { id: string; name: string }[];
}

function searchTerm(q: string | undefined): string | undefined {
  const cleaned = (q ?? '').replace(/[^\p{L}\p{N}\s@.+-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  return cleaned.length >= 2 ? cleaned : undefined;
}

/** Ek iletişim bilgilerinde eşleşen müşteri kimlikleri (RLS: yalnız görünen müşterilerin iletişimi döner). En fazla 50 (URL boyu). */
async function contactMatches(ctx: OrgContext, q: string): Promise<string[]> {
  const digits = q.replace(/\D/g, '');
  const filters = [`value.ilike.*${q}*`, digits.length >= 4 ? `value_key.like.*${digits.slice(-10)}*` : null].filter(Boolean).join(',');
  const { data } = await readOrThrow('İletişim bilgileri', ctx.supabase.from('customer_contacts').select('customer_id').eq('organization_id', ctx.org.id).or(filters).limit(50));
  return [...new Set((data ?? []).map((r) => r.customer_id))];
}

export async function listCustomersV2(ctx: OrgContext, f: CustomerListFilters) {
  const mode = await getCrmMode(ctx);
  const q = searchTerm(f.q);
  const extended = mode.available;
  const tagFilter = extended && f.tag && isUuid(f.tag) ? f.tag : undefined;
  const base = extended
    ? `id, full_name, phone, email, source, created_at, lifecycle_stage, assigned_to, archived_at, anonymized_at, leads:leads(count), tags:customer_tag_links(tag:customer_tags(id, name))${tagFilter ? ', tagged:customer_tag_links!inner(tag_id)' : ''}`
    : 'id, full_name, phone, email, source, created_at, leads:leads(count)';
  // Bölge süzgeci de sorgunun içinde (iki düzey inner join): kimlik listesi taşınmaz; görünürlük (RLS) kriter tablolarında da geçerli
  const select = f.region ? `${base}, ${REGION_EMBED}` : base;
  let query = ctx.supabase.from('customers').select(select, { count: 'exact' }).eq('organization_id', ctx.org.id).is('deleted_at', null);
  if (extended) {
    query = f.archived ? query.not('archived_at', 'is', null) : query.is('archived_at', null);
    if (f.stage) query = query.eq('lifecycle_stage', f.stage);
    if (f.assigned === 'me') query = query.eq('assigned_to', ctx.user.id);
    else if (f.assigned === 'none') query = query.is('assigned_to', null);
    else if (f.assigned && isUuid(f.assigned)) query = query.eq('assigned_to', f.assigned);
    // Etiket filtresi sorgunun içinde (inner join): URL'de kimlik listesi taşınmaz, büyük etiketlerde de çalışır
    if (tagFilter) query = query.eq('tagged.tag_id', tagFilter);
  }
  if (f.ids) query = query.in('id', f.ids);
  if (f.region) query = applyRegionFilter(query, f.region, istanbulToday());
  if (q) {
    const digits = q.replace(/\D/g, '');
    const extra = extended ? await contactMatches(ctx, q) : [];
    query = query.or(
      [turkishMatch('full_name', q), `email.ilike.*${q}*`, digits.length >= 4 ? `phone_key.like.*${digits.slice(-10)}*` : null, extra.length ? `id.in.(${extra.join(',')})` : null]
        .filter(Boolean)
        .join(','),
    );
  }
  const from = (f.page - 1) * CRM_PAGE_SIZE;
  const { data, count, error } = await query.order('created_at', { ascending: false }).order('id').range(from, from + CRM_PAGE_SIZE - 1);
  if (error && f.region && error.code !== 'PGRST103') {
    // Arama kriterleri (SC) uygulanmamış eski şemada bölge süzgeci kullanılamaz: boş liste + işaret (sayfa açıklar).
    // Yalnız kriter tablolarının eksik ilişki / sütunu böyle sayılır; diğer her hata aşağıda atılır. İkisi de raporlanır.
    const kind = classifyRegionError(error);
    await reportError({
      kind: 'server',
      name: 'CustomerRegionFilterError',
      message: `Müşteri bölge filtresi sorgusu başarısız (${kind === 'unavailable' ? 'şema eksik' : 'beklenmeyen'}): ${error.code ?? '-'} ${error.message}`,
      routePath: '/admin/musteriler',
      routeType: 'render',
      source: 'customer-region-filter',
    });
    if (kind === 'unavailable') return { rows: [], total: 0, pageCount: 0, regionUnavailable: true };
  }
  if (error && error.code !== 'PGRST103') throw new Error(`Müşteriler yüklenemedi: ${error.message}`);
  type Row = {
    id: string;
    full_name: string;
    phone: string | null;
    email: string | null;
    source: LeadSource | null;
    created_at: string;
    lifecycle_stage?: string;
    assigned_to?: string | null;
    archived_at?: string | null;
    anonymized_at?: string | null;
    leads: { count: number }[];
    tags?: { tag: Rel<{ id: string; name: string }> }[];
  };
  const rows = ((data ?? []) as unknown as Row[]).map<CustomerListRow>((c) => ({
    id: c.id,
    fullName: c.full_name,
    phone: c.phone,
    email: c.email,
    source: c.source,
    createdAt: c.created_at,
    leads: c.leads?.[0]?.count ?? 0,
    stage: isLifecycleStage(c.lifecycle_stage) ? c.lifecycle_stage : null,
    assignedTo: c.assigned_to ?? null,
    archived: Boolean(c.archived_at),
    anonymized: Boolean(c.anonymized_at),
    tags: (c.tags ?? []).map((t) => one(t.tag)).filter((t): t is { id: string; name: string } => Boolean(t)),
  }));
  return { rows, total: count ?? 0, pageCount: Math.ceil((count ?? 0) / CRM_PAGE_SIZE), regionUnavailable: false };
}

export interface CustomerTag {
  id: string;
  name: string;
}

export async function listTags(ctx: OrgContext): Promise<CustomerTag[]> {
  const mode = await getCrmMode(ctx);
  if (!mode.available) return [];
  const { data } = await readOrThrow('Etiketler', ctx.supabase.from('customer_tags').select('id, name').eq('organization_id', ctx.org.id).order('name').limit(300));
  return (data ?? []) as CustomerTag[];
}

export interface CustomerProfile {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
  source: LeadSource | null;
  kvkkConsentAt: string | null;
  createdAt: string;
  updatedAt: string;
  stage: LifecycleStage | null;
  customerType: CustomerType | null;
  preferredContact: ContactKind | null;
  area: string | null;
  assignedTo: string | null;
  archivedAt: string | null;
  anonymizedAt: string | null;
}

export interface CustomerContact {
  id: string;
  kind: ContactKind;
  value: string;
  label: string | null;
}

export interface DuplicateCandidate {
  id: string;
  fullName: string;
  reason: string;
  createdAt: string;
}

export async function getCustomerProfile(ctx: OrgContext, id: string) {
  if (!isUuid(id)) return null;
  const mode = await getCrmMode(ctx);
  const base = 'id, full_name, phone, email, notes, source, kvkk_consent_at, created_at, updated_at, deleted_at';
  const { data: raw, error: rawError } = await ctx.supabase
    .from('customers')
    .select(mode.available ? `${base}, lifecycle_stage, customer_type, preferred_contact, area, assigned_to, archived_at, anonymized_at` : base)
    .eq('id', id)
    .eq('organization_id', ctx.org.id)
    .is('deleted_at', null)
    .maybeSingle();
  if (rawError) throw new Error(`Müşteri yüklenemedi: ${rawError.message}`);
  if (!raw) return null;
  const c = raw as unknown as Record<string, string | null> & { source: LeadSource | null };
  const customer: CustomerProfile = {
    id: c.id as string,
    fullName: c.full_name as string,
    phone: c.phone,
    email: c.email,
    notes: c.notes,
    source: c.source,
    kvkkConsentAt: c.kvkk_consent_at,
    createdAt: c.created_at as string,
    updatedAt: c.updated_at as string,
    stage: isLifecycleStage(c.lifecycle_stage) ? c.lifecycle_stage : null,
    customerType: isCustomerType(c.customer_type) ? c.customer_type : null,
    preferredContact: (['phone', 'whatsapp', 'email'] as const).find((k) => k === c.preferred_contact) ?? null,
    area: c.area ?? null,
    assignedTo: c.assigned_to ?? null,
    archivedAt: c.archived_at ?? null,
    anonymizedAt: c.anonymized_at ?? null,
  };

  const [leads, appointments, collections, contacts, links, duplicates, lastActivity] = await Promise.all([
    ctx.supabase
      .from('leads')
      .select('id, status, source, intent, created_at, assigned_to, property:properties(title, reference_no)')
      .eq('customer_id', id)
      .is('deleted_at', null)
      .order('created_at', { ascending: false }),
    ctx.can('appointments.read')
      ? ctx.supabase.from('appointments').select('id, scheduled_at, status, property:properties(title, reference_no)', { count: 'exact' }).eq('customer_id', id).order('scheduled_at', { ascending: false }).limit(20)
      : Promise.resolve({ data: [] }),
    ctx.can('collections.manage')
      ? ctx.supabase.from('collections').select('id, title, token, view_count, created_at, revoked_at, expires_at').eq('customer_id', id).order('created_at', { ascending: false })
      : Promise.resolve({ data: [] }),
    mode.available ? ctx.supabase.from('customer_contacts').select('id, kind, value, label').eq('customer_id', id).order('created_at') : Promise.resolve({ data: [] }),
    mode.available ? ctx.supabase.from('customer_tag_links').select('tag:customer_tags(id, name)').eq('customer_id', id) : Promise.resolve({ data: [] }),
    mode.available && !customer.anonymizedAt && ctx.can('leads.delete') ? readOrThrow('Benzer müşteriler', ctx.supabase.rpc('crm_customer_duplicates', { p_customer: id })) : Promise.resolve({ data: [] }),
    readOrThrow(
      'Talep geçmişi',
      ctx.supabase
        .from('lead_activities')
        .select('created_at, lead:leads!inner(customer_id)')
        .eq('lead.customer_id', id)
        .order('created_at', { ascending: false })
        .limit(1),
    ),
  ]);
  for (const r of [leads, appointments, collections, contacts, links]) {
    const e = (r as { error?: { message: string } | null }).error;
    if (e) throw new Error(`Müşteri ayrıntısı yüklenemedi: ${e.message}`);
  }
  return {
    customer,
    mode,
    appointmentCount: (appointments as { count?: number | null }).count ?? (appointments.data ?? []).length,
    leads: (leads.data ?? []) as unknown as { id: string; status: LeadStatus; source: LeadSource; intent: Enums<'lead_intent'>; created_at: string; assigned_to: string | null; property: Rel<{ title: string; reference_no: string }> }[],
    appointments: (appointments.data ?? []) as unknown as { id: string; scheduled_at: string; status: Enums<'appointment_status'>; property: Rel<{ title: string; reference_no: string }> }[],
    collections: (collections.data ?? []) as { id: string; title: string; token: string | null; view_count: number; created_at: string; revoked_at: string | null; expires_at: string | null }[],
    contacts: (contacts.data ?? []) as CustomerContact[],
    tags: ((links.data ?? []) as unknown as { tag: Rel<CustomerTag> }[]).map((l) => one(l.tag)).filter((t): t is CustomerTag => Boolean(t)),
    duplicates: ((duplicates.data ?? []) as { id: string; full_name: string; reason: string; created_at: string }[]).map<DuplicateCandidate>((d) => ({
      id: d.id,
      fullName: d.full_name,
      reason: d.reason,
      createdAt: d.created_at,
    })),
    lastActivityAt: ((lastActivity.data ?? []) as { created_at: string }[])[0]?.created_at ?? null,
  };
}

/** Atama seçimi: yalnız atama yetkisi olan için üye listesi (danışman 'own' kipinde atama göremez) */
export async function getAssignableMembers(ctx: OrgContext): Promise<Member[]> {
  const mode = await getCrmMode(ctx);
  if (!mode.canAssign) return [];
  return getMembers(ctx);
}
