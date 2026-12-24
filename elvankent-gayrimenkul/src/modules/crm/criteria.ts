import 'server-only';
import { getT } from '#i18n';
import { KATALOG } from '@/i18n/tr/taksonomi/katalog';
import { isUuid } from '@/lib/utils';
import { getTaxonomy } from '@/modules/properties/taxonomy';
import { featureName, propertyTypeName } from '@/modules/properties/taxonomy-labels';
import type { OrgContext } from '@/platform/auth/session';
import type { CriteriaCategory, CriteriaStatus } from './criteria-schema';

/**
 * P2-D · Arama kriterleri (okuma). Görünürlük RLS ile (P2-A kısıtlayıcı kural): danışman yalnız görebildiği müşterinin
 * kriterlerini görür. SC uygulanmamışsa (eski şema) `available: false` döner, ekranlar bölümü gizler.
 */
const LEGACY = new Set(['42P01', 'PGRST205', 'PGRST204', '42703']);

export interface CriteriaLocation {
  cityId: number;
  districtId: number | null;
  neighborhoodId: number | null;
}

export interface Criteria {
  id: string;
  customerId: string;
  leadId: string | null;
  title: string | null;
  listingType: 'sale' | 'rent';
  category: CriteriaCategory | null;
  propertyTypeIds: number[] | null;
  locationAny: boolean;
  locations: CriteriaLocation[];
  budgetMin: number | null;
  budgetMax: number | null;
  currency: string;
  budgetAny: boolean;
  m2Min: number | null;
  m2Max: number | null;
  m2Any: boolean;
  roomCounts: number[] | null;
  requiredFeatureIds: number[];
  preferredFeatureIds: number[];
  priority: 'low' | 'normal' | 'high';
  validUntil: string | null;
  status: CriteriaStatus;
  statusChangedAt: string;
  notes: string | null;
  source: 'panel' | 'web' | 'lead';
  version: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

const SELECT =
  'id, customer_id, lead_id, title, listing_type, category, property_type_ids, location_any, budget_min, budget_max, currency, budget_any, m2_min, m2_max, m2_any, room_counts, required_feature_ids, preferred_feature_ids, priority, valid_until, status, status_changed_at, notes, source, version, created_by, created_at, updated_at, search_criteria_locations(city_id, district_id, neighborhood_id)';

type Row = Record<string, unknown> & { search_criteria_locations?: { city_id: number; district_id: number | null; neighborhood_id: number | null }[] };

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

function toCriteria(r: Row): Criteria {
  return {
    id: String(r.id),
    customerId: String(r.customer_id),
    leadId: (r.lead_id as string | null) ?? null,
    title: (r.title as string | null) ?? null,
    listingType: r.listing_type as 'sale' | 'rent',
    category: (r.category as CriteriaCategory | null) ?? null,
    propertyTypeIds: (r.property_type_ids as number[] | null) ?? null,
    locationAny: Boolean(r.location_any),
    locations: (r.search_criteria_locations ?? [])
      .map((l) => ({ cityId: l.city_id, districtId: l.district_id, neighborhoodId: l.neighborhood_id }))
      .sort((a, b) => a.cityId - b.cityId || (a.districtId ?? 0) - (b.districtId ?? 0) || (a.neighborhoodId ?? 0) - (b.neighborhoodId ?? 0)),
    budgetMin: num(r.budget_min),
    budgetMax: num(r.budget_max),
    currency: String(r.currency ?? 'TRY'),
    budgetAny: Boolean(r.budget_any),
    m2Min: num(r.m2_min),
    m2Max: num(r.m2_max),
    m2Any: Boolean(r.m2_any),
    roomCounts: (r.room_counts as number[] | null) ?? null,
    requiredFeatureIds: (r.required_feature_ids as number[]) ?? [],
    preferredFeatureIds: (r.preferred_feature_ids as number[]) ?? [],
    priority: (r.priority as Criteria['priority']) ?? 'normal',
    validUntil: (r.valid_until as string | null) ?? null,
    status: r.status as CriteriaStatus,
    statusChangedAt: String(r.status_changed_at),
    notes: (r.notes as string | null) ?? null,
    source: r.source as Criteria['source'],
    version: Number(r.version),
    createdBy: (r.created_by as string | null) ?? null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export async function getCustomerCriteria(ctx: OrgContext, customerId: string): Promise<{ available: boolean; items: Criteria[] }> {
  if (!isUuid(customerId)) return { available: true, items: [] };
  const { data, error } = await ctx.supabase
    .from('search_criteria')
    .select(SELECT)
    .eq('organization_id', ctx.org.id)
    .eq('customer_id', customerId)
    .order('status', { ascending: true })
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) {
    if (LEGACY.has(error.code ?? '')) return { available: false, items: [] };
    throw new Error(`Arama kriterleri yüklenemedi: ${error.message}`); // i18n-disi: yalnız sunucu günlüğü
  }
  // Aktif önce, sonra beklemede, karşılandı, iptal
  const order: Record<CriteriaStatus, number> = { active: 0, on_hold: 1, fulfilled: 2, cancelled: 3 };
  const items = ((data ?? []) as unknown as Row[]).map(toCriteria).sort((a, b) => order[a.status] - order[b.status] || b.createdAt.localeCompare(a.createdAt));
  return { available: true, items };
}

export async function getLeadCriteria(ctx: OrgContext, leadId: string): Promise<{ available: boolean; items: Criteria[] }> {
  if (!isUuid(leadId)) return { available: true, items: [] };
  const { data, error } = await ctx.supabase.from('search_criteria').select(SELECT).eq('organization_id', ctx.org.id).eq('lead_id', leadId).limit(20);
  if (error) {
    if (LEGACY.has(error.code ?? '')) return { available: false, items: [] };
    throw new Error(`Arama kriterleri yüklenemedi: ${error.message}`); // i18n-disi: yalnız sunucu günlüğü
  }
  return { available: true, items: ((data ?? []) as unknown as Row[]).map(toCriteria) };
}

export interface CriteriaEvent {
  id: number;
  criteriaId: string;
  version: number;
  action: 'created' | 'updated' | 'status' | 'merged' | 'anonymized';
  changedBy: string | null;
  at: string;
  snapshot: Record<string, unknown>;
}

export async function getCriteriaHistory(ctx: OrgContext, criteriaIds: string[]): Promise<CriteriaEvent[]> {
  const ids = criteriaIds.filter(isUuid);
  if (ids.length === 0) return [];
  const { data, error } = await ctx.supabase
    .from('search_criteria_events')
    .select('id, criteria_id, version, action, changed_by, created_at, snapshot')
    .in('criteria_id', ids)
    .order('version', { ascending: false })
    .limit(200);
  if (error) {
    if (LEGACY.has(error.code ?? '')) return [];
    throw new Error(`Kriter geçmişi yüklenemedi: ${error.message}`); // i18n-disi: yalnız sunucu günlüğü
  }
  return (data ?? []).map((e) => ({
    id: e.id,
    criteriaId: e.criteria_id,
    version: e.version,
    action: e.action as CriteriaEvent['action'],
    changedBy: e.changed_by,
    at: e.created_at,
    snapshot: (e.snapshot ?? {}) as Record<string, unknown>,
  }));
}

/**
 * Kriter yazma hakkı. `crm.requests` her pakettedir; paket matrisi kapalıyken (eski kip) küme bu anahtarı içermez, o zaman talep
 * yazma hakkı (`crm.leads`) yeterlidir. Matris açıkken kısıtlı abonelikte okunur ama yazılır değildir. Veritabanı ayrıca karar verir.
 */
export function canWriteCriteria(ctx: Pick<OrgContext, 'can' | 'hasFeature' | 'canUseFeature'>): boolean {
  if (!ctx.can('leads.update')) return false;
  if (ctx.canUseFeature('crm.requests')) return true;
  return !ctx.hasFeature('crm.requests') && ctx.canUseFeature('crm.leads');
}

/** Kriterler ekranda görünür mü (eski kipte de: talep yönetiminin parçası) */
export function canReadCriteria(ctx: Pick<OrgContext, 'hasFeature' | 'can'>): boolean {
  return ctx.can('leads.read') && (ctx.hasFeature('crm.requests') || ctx.hasFeature('crm.leads'));
}

/** İstemciye gönderilen sade taksonomi, tür ve özellik adları sayfa dilinde (mahalleler gönderilmez; seçilen ilçe için ayrıca yüklenir) */
export async function getCriteriaTaxonomy() {
  const tax = await getTaxonomy();
  const tKatalog = getT(KATALOG);
  return {
    tax,
    client: {
      cities: tax.cities.map((c) => ({ id: c.id, name: c.name })),
      districts: tax.districts.map((d) => ({ id: d.id, city_id: d.city_id, name: d.name })),
      propertyTypes: tax.propertyTypes.map((p) => ({ id: p.id, category: p.category, name: propertyTypeName(p, tKatalog) })),
      features: tax.features.map((f) => ({ id: f.id, label: featureName(f, tKatalog), feature_group: f.feature_group })),
    },
  };
}
