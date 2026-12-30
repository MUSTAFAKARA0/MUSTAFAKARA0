import 'server-only';
import { cache } from 'react';
import { formatNumber, formatPrice } from '@/lib/format';
import { isUuid, one } from '@/lib/utils';
import type { OrgContext } from '@/platform/auth/session';
import type { Enums } from '@/types/supabase';
import { LOST_REASON_LABELS, isLostReason, isPriority, type LostReason, type Priority, type StageKind } from './constants';

/**
 * P2-B · Satış hattı sorguları. Hepsi çağıranın oturumuyla (RLS ve P2-A danışman görünürlüğü geçerli): pano, özet, aşama
 * geçmişi ve zaman çizelgesi aynı kuralı paylaşır. SP (supabase/pending/20261215000001_sales_pipeline.sql) uygulanmamışsa
 * (eski şema) `getStages` boş döner ve sayfalar bugünkü görünümle çalışır.
 */
type Rel<T> = T | T[] | null;

export interface Stage {
  id: string;
  name: string;
  kind: StageKind;
  systemKey: string | null;
  sortOrder: number;
  archived: boolean;
}

const LEGACY = new Set(['42P01', 'PGRST205', 'PGRST204', '42703']);

/** İstek başına bir kez. Tablo yoksa `available: false` (eski şema). */
export const getStages = cache(async (ctx: OrgContext, includeArchived = false): Promise<{ available: boolean; stages: Stage[] }> => {
  let q = ctx.supabase
    .from('pipeline_stages')
    .select('id, name, kind, system_key, sort_order, archived_at')
    .eq('organization_id', ctx.org.id)
    .order('sort_order')
    .order('name');
  if (!includeArchived) q = q.is('archived_at', null);
  const { data, error } = await q;
  if (error) {
    if (LEGACY.has(error.code ?? '')) return { available: false, stages: [] };
    throw new Error(`Satış aşamaları yüklenemedi: ${error.message}`);
  }
  return {
    available: true,
    stages: (data ?? []).map((s) => ({
      id: s.id,
      name: s.name,
      kind: (['open', 'won', 'lost'] as const).find((k) => k === s.kind) ?? 'open',
      systemKey: s.system_key,
      sortOrder: s.sort_order,
      archived: Boolean(s.archived_at),
    })),
  };
});

/**
 * Aşama başına açık talep sayısı (çöp kutusundakiler dahil; veritabanının arşivleme kuralıyla aynı). Satırlar okunup sayılmaz:
 * veri API'si istek başına 1.000 satırda keser. RLS çağıranın oturumudur.
 */
export async function openLeadCounts(ctx: OrgContext, stages: Pick<Stage, 'id'>[]): Promise<Map<string, number>> {
  const counts = await Promise.all(
    stages.map(async ({ id }): Promise<[string, number]> => {
      const { count, error } = await ctx.supabase
        .from('leads')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', ctx.org.id)
        .eq('stage_id', id)
        .is('outcome', null);
      if (error || count === null) throw new Error(`Aşama talep sayıları yüklenemedi: ${error?.message ?? 'sayı yok'}`);
      return [id, count];
    }),
  );
  return new Map(counts);
}

export interface BoardCard {
  id: string;
  version: number;
  stageId: string;
  priority: Priority;
  expectedValue: number | null;
  currency: string;
  intent: Enums<'lead_intent'> | null;
  assignedTo: string | null;
  stageChangedAt: string | null;
  createdAt: string;
  outcome: 'won' | 'lost' | null;
  lostReason: LostReason | null;
  /** Kartta yalnız ad (telefon / e-posta panoda çoğaltılmaz) */
  customerName: string;
  customerId: string | null;
  propertyRef: string | null;
}

const CARD_SELECT =
  'id, version, stage_id, priority, expected_value, currency, intent, assigned_to, stage_changed_at, created_at, outcome, lost_reason, customer:customers(id, full_name), property:properties(reference_no)';

type CardRow = {
  id: string;
  version: number;
  stage_id: string | null;
  priority: string;
  expected_value: number | null;
  currency: string;
  intent: Enums<'lead_intent'> | null;
  assigned_to: string | null;
  stage_changed_at: string | null;
  created_at: string;
  outcome: string | null;
  lost_reason: string | null;
  customer: Rel<{ id: string; full_name: string }>;
  property: Rel<{ reference_no: string }>;
};

function toCard(r: CardRow): BoardCard | null {
  if (!r.stage_id) return null;
  const c = one(r.customer);
  return {
    id: r.id,
    version: r.version,
    stageId: r.stage_id,
    priority: isPriority(r.priority) ? r.priority : 'normal',
    expectedValue: r.expected_value === null ? null : Number(r.expected_value),
    currency: r.currency,
    intent: r.intent,
    assignedTo: r.assigned_to,
    stageChangedAt: r.stage_changed_at,
    createdAt: r.created_at,
    outcome: r.outcome === 'won' || r.outcome === 'lost' ? r.outcome : null,
    lostReason: isLostReason(r.lost_reason) ? r.lost_reason : null,
    customerName: c?.full_name ?? 'Müşteri',
    customerId: c?.id ?? null,
    propertyRef: one(r.property)?.reference_no ?? null,
  };
}

export const BOARD_OPEN_LIMIT = 500;
export const BOARD_CLOSED_DAYS = 30;

/** Pano: açık talepler (aşamalı) + son 30 günün kazanılan / kaybedilenleri. RLS: danışman yalnız görebildiklerini görür. */
export async function getBoard(ctx: OrgContext, f: { mine?: boolean } = {}) {
  const since = new Date(Date.now() - BOARD_CLOSED_DAYS * 86_400_000).toISOString();
  let open = ctx.supabase
    .from('leads')
    .select(CARD_SELECT)
    .eq('organization_id', ctx.org.id)
    .is('deleted_at', null)
    .is('outcome', null)
    .not('stage_id', 'is', null);
  let closed = ctx.supabase
    .from('leads')
    .select(CARD_SELECT)
    .eq('organization_id', ctx.org.id)
    .is('deleted_at', null)
    .not('outcome', 'is', null)
    .gte('stage_changed_at', since);
  if (f.mine) {
    open = open.eq('assigned_to', ctx.user.id);
    closed = closed.eq('assigned_to', ctx.user.id);
  }
  const [o, c] = await Promise.all([
    open.order('stage_changed_at', { ascending: false }).limit(BOARD_OPEN_LIMIT),
    closed.order('stage_changed_at', { ascending: false }).limit(100),
  ]);
  if (o.error) throw new Error(`Pano yüklenemedi: ${o.error.message}`);
  if (c.error) throw new Error(`Pano yüklenemedi: ${c.error.message}`);
  const rank: Record<Priority, number> = { high: 0, normal: 1, low: 2 };
  const cards = [...((o.data ?? []) as unknown as CardRow[]), ...((c.data ?? []) as unknown as CardRow[])]
    .map(toCard)
    .filter((x): x is BoardCard => Boolean(x))
    .sort((a, b) => rank[a.priority] - rank[b.priority] || (b.stageChangedAt ?? '').localeCompare(a.stageChangedAt ?? ''));
  return { cards, truncated: (o.data ?? []).length >= BOARD_OPEN_LIMIT };
}

export interface PipelineSummary {
  stages: { stage: string; count: number; value: number }[];
  won: { count: number; value: number };
  lost: { count: number; value: number };
  lostReasons: Partial<Record<LostReason, number>>;
}

/** Beklenen ret, okuma hatası değil: işlev henüz kurulmamış ya da ofisin paketi bitmiş (kayıtlar okunur, özet ve zaman çizelgesi verilmez) */
const isUnavailable = (error: { code?: string; message: string }) => LEGACY.has(error.code ?? '') || error.code === 'PGRST202' || error.message === 'plan_feature_missing';

/** Panonun üst kutuları. Özet yoksa bilinmeyen sayılar 0 ya da "—" diye yazılmaz; yalnız kartlardan sayılabilen açık talep kalır. */
export function summaryTiles(summary: PipelineSummary | null, openCards: number, truncated: boolean): { label: string; value: string }[] {
  if (!summary) return [{ label: 'Açık talep', value: `${formatNumber(openCards)}${truncated ? '+' : ''}` }];
  const openValue = summary.stages.reduce((a, s) => a + s.value, 0);
  const topLost = Object.entries(summary.lostReasons).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0];
  return [
    { label: 'Açık talep', value: formatNumber(summary.stages.reduce((a, s) => a + s.count, 0)) },
    { label: 'Hattaki tahmini değer', value: openValue > 0 ? formatPrice(openValue) : '—' },
    { label: 'Kazanılan (90 gün)', value: `${formatNumber(summary.won.count)}${summary.won.value ? ` · ${formatPrice(summary.won.value)}` : ''}` },
    { label: 'Kaybedilen (90 gün)', value: `${formatNumber(summary.lost.count)}${topLost ? ` · en sık: ${LOST_REASON_LABELS[topLost[0] as LostReason]}` : ''}` },
  ];
}

export async function getPipelineSummary(ctx: OrgContext, mine = false): Promise<PipelineSummary | null> {
  const { data, error } = await ctx.supabase.rpc('crm_pipeline_summary', { p_org: ctx.org.id, p_mine: mine });
  if (error) {
    if (isUnavailable(error)) return null;
    throw new Error(`Satış özeti yüklenemedi: ${error.message}`);
  }
  const d = (data ?? {}) as {
    stages?: { stage: string; count: number; value: number }[];
    won?: { count: number; value: number };
    lost?: { count: number; value: number };
    lost_reasons?: Record<string, number>;
  };
  return {
    stages: (d.stages ?? []).map((s) => ({
      stage: s.stage,
      count: Number(s.count),
      value: Number(s.value),
    })),
    won: { count: Number(d.won?.count ?? 0), value: Number(d.won?.value ?? 0) },
    lost: {
      count: Number(d.lost?.count ?? 0),
      value: Number(d.lost?.value ?? 0),
    },
    lostReasons: Object.fromEntries(Object.entries(d.lost_reasons ?? {}).filter(([k]) => isLostReason(k))) as Partial<Record<LostReason, number>>,
  };
}

export interface StageEvent {
  id: number;
  at: string;
  fromStageId: string | null;
  toStageId: string | null;
  outcome: 'won' | 'lost' | null;
  lostReason: LostReason | null;
  changedBy: string | null;
}

export async function getLeadStageHistory(ctx: OrgContext, leadId: string): Promise<StageEvent[]> {
  if (!isUuid(leadId)) return [];
  const { data, error } = await ctx.supabase
    .from('lead_stage_events')
    .select('id, created_at, from_stage_id, to_stage_id, outcome, lost_reason, changed_by')
    .eq('lead_id', leadId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) {
    if (!LEGACY.has(error.code ?? '')) throw new Error(`Aşama geçmişi yüklenemedi: ${error.message}`);
    return [];
  }
  return (data ?? []).map((e) => ({
    id: e.id,
    at: e.created_at,
    fromStageId: e.from_stage_id,
    toStageId: e.to_stage_id,
    outcome: e.outcome === 'won' || e.outcome === 'lost' ? e.outcome : null,
    lostReason: isLostReason(e.lost_reason) ? e.lost_reason : null,
    changedBy: e.changed_by,
  }));
}

export interface TimelineItem {
  at: string;
  kind: 'lead_created' | 'stage_changed' | 'activity' | 'assignment' | 'appointment' | 'collection';
  leadId: string | null;
  refId: string;
  title: string;
  detail: Record<string, unknown>;
}

export async function getCustomerTimeline(ctx: OrgContext, customerId: string): Promise<TimelineItem[] | null> {
  if (!isUuid(customerId)) return [];
  const { data, error } = await ctx.supabase.rpc('crm_customer_timeline', {
    p_customer: customerId,
    p_limit: 150,
  });
  if (error) {
    if (isUnavailable(error)) return null;
    throw new Error(`Zaman çizelgesi yüklenemedi: ${error.message}`);
  }
  const kinds = new Set(['lead_created', 'stage_changed', 'activity', 'assignment', 'appointment', 'collection']);
  return (data ?? [])
    .filter((r) => kinds.has(r.kind))
    .map((r) => ({
      at: r.at,
      kind: r.kind as TimelineItem['kind'],
      leadId: r.lead_id,
      refId: r.ref_id,
      title: r.title,
      detail: (r.detail ?? {}) as Record<string, unknown>,
    }));
}

/**
 * Standart aşamalar arasında taşıma hakkı. `crm.stages_standard` her pakette vardır; paket matrisi kapalıyken (eski kip) küme
 * bu anahtarı içermez, o zaman talep yazma hakkı (`crm.leads`) yeterlidir. Matris açıkken kısıtlı abonelikte okunur ama
 * yazılır değildir, taşıma reddedilir. Veritabanı (aa0 abonelik koruması, `crm_move_lead`) ayrıca karar verir.
 */
export function canMoveStages(ctx: Pick<OrgContext, 'can' | 'hasFeature' | 'canUseFeature'>): boolean {
  if (!ctx.can('leads.update')) return false;
  if (ctx.canUseFeature('crm.stages_standard')) return true;
  return !ctx.hasFeature('crm.stages_standard') && ctx.canUseFeature('crm.leads');
}
