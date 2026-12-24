import 'server-only';
import { getT } from '#i18n';
import { ESLESMELER } from '@/i18n/tr/panel/eslesmeler';
import { isUuid } from '@/lib/utils';
import { chunkIds } from '@/lib/supabase/fetch-all';
import type { OrgContext } from '@/platform/auth/session';

/**
 * P3-1 · KARAYS Match (okuma). Kural veritabanında tektir (_crm_match_pairs); bu modül yalnız sonucu okur ve ilan /
 * müşteri bilgisiyle birleştirir. Görünürlük RLS ile (danışman yalnız görebildiği müşterinin kriterini görür).
 * Paket: match.core (Profesyonel, Kurumsal). Fonksiyon yoksa (bekleyen dosya uygulanmamış, eski şema) `available: false`;
 * paket yoksa `locked: true`; askıdaki ofiste `suspended: true`. Bu modül hiçbir şey yazmaz.
 */
export type CheckState = 'ok' | 'any' | 'unknown' | 'near' | 'fail';
export type MatchChecks = Record<'listing_type' | 'category' | 'property_type' | 'location' | 'budget' | 'm2' | 'rooms' | 'required_features', CheckState>;

export interface PropertyMatch {
  propertyId: string;
  kind: 'exact' | 'near';
  checks: MatchChecks;
  preferredHit: number;
  preferredTotal: number;
  m2Basis: 'gross' | 'net' | null;
  m2: number | null;
  price: number | null;
  currency: string;
  budgetGap: number | null;
  title: string;
  referenceNo: string;
  roomsLabel: string | null;
}

export interface CriteriaMatch {
  criteriaId: string;
  customerId: string;
  customerName: string;
  kind: 'exact' | 'near';
  checks: MatchChecks;
  preferredHit: number;
  preferredTotal: number;
  m2Basis: 'gross' | 'net' | null;
  budgetGap: number | null;
}

export interface MatchState {
  available: boolean;
  locked: boolean;
  suspended: boolean;
}

const LEGACY = new Set(['PGRST202', '42883']);
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

function stateOf(error: { code?: string; message?: string } | null): MatchState | 'error' | null {
  if (!error) return null;
  if (LEGACY.has(error.code ?? '') && /crm_match_for_/.test(error.message ?? '')) return { available: false, locked: false, suspended: false };
  if (/feature_unavailable/.test(error.message ?? '')) return { available: true, locked: true, suspended: false };
  if (/subscription_suspended/.test(error.message ?? '')) return { available: true, locked: false, suspended: true };
  return 'error';
}

export const MATCH_LIMIT = 50;

/** Bir müşterinin kriterleri için uygun ilanlar (kesin + bütçeye yakın), kriter kimliğine göre */
export async function getCriteriaMatches(
  ctx: OrgContext,
  criteriaIds: string[],
): Promise<MatchState & { byCriteria: Record<string, { exactCount: number; items: PropertyMatch[] }> }> {
  const ids = criteriaIds.filter(isUuid);
  const empty = { byCriteria: {} as Record<string, { exactCount: number; items: PropertyMatch[] }> };
  if (!ctx.hasFeature('match.core')) return { available: true, locked: true, suspended: false, ...empty };
  if (ids.length === 0) return { available: true, locked: false, suspended: false, ...empty };
  const results = await Promise.all(ids.map((id) => ctx.supabase.rpc('crm_match_for_criteria', { p_criteria: id, p_include_near: true })));
  const byCriteria: Record<string, { exactCount: number; items: PropertyMatch[] }> = {};
  const propIds = new Set<string>();
  for (const [i, r] of results.entries()) {
    const st = stateOf(r.error);
    if (st === 'error') throw r.error;
    if (st) return { ...st, ...empty };
    const d = r.data as { exact_count: number; matches: Record<string, unknown>[] };
    const items = d.matches.slice(0, MATCH_LIMIT).map((m) => {
      propIds.add(String(m.property_id));
      return {
        propertyId: String(m.property_id),
        kind: m.kind as 'exact' | 'near',
        checks: m.checks as MatchChecks,
        preferredHit: Number(m.preferred_hit),
        preferredTotal: Number(m.preferred_total),
        m2Basis: (m.m2_basis as 'gross' | 'net' | null) ?? null,
        m2: num(m.m2),
        price: num(m.price),
        currency: String(m.currency),
        budgetGap: num(m.budget_gap),
        title: '',
        referenceNo: '',
        roomsLabel: null,
      } satisfies PropertyMatch;
    });
    byCriteria[ids[i]] = { exactCount: Number(d.exact_count), items };
  }
  if (propIds.size > 0) {
    // Ölçüt başına 50 ilan: birkaç ölçütte kimlik listesi tek adrese sığmaz
    const parts = await Promise.all(chunkIds([...propIds]).map((ids) => ctx.supabase.from('properties').select('id, title, reference_no, rooms_label').in('id', ids)));
    for (const { error } of parts) if (error) throw error;
    const byId = new Map(parts.flatMap((r) => r.data ?? []).map((p) => [p.id, p]));
    for (const c of Object.values(byCriteria)) {
      for (const m of c.items) {
        const p = byId.get(m.propertyId);
        m.title = p?.title ?? getT(ESLESMELER)('ilan');
        m.referenceNo = p?.reference_no ?? '';
        m.roomsLabel = p?.rooms_label ?? null;
      }
    }
  }
  return { available: true, locked: false, suspended: false, byCriteria };
}

/** Bir ilana uyan müşteri kriterleri (yalnız çağıranın görebildiği müşteriler; iletişim bilgisi yok) */
export async function getPropertyMatches(ctx: OrgContext, propertyId: string): Promise<MatchState & { exactCount: number; items: CriteriaMatch[] }> {
  const empty = { exactCount: 0, items: [] as CriteriaMatch[] };
  if (!isUuid(propertyId)) return { available: false, locked: false, suspended: false, ...empty };
  if (!ctx.hasFeature('match.core')) return { available: true, locked: true, suspended: false, ...empty };
  const r = await ctx.supabase.rpc('crm_match_for_property', { p_property: propertyId, p_include_near: true });
  const st = stateOf(r.error);
  if (st === 'error') throw r.error;
  if (st) return { ...st, ...empty };
  const d = r.data as { exact_count: number; matches: Record<string, unknown>[] };
  return {
    available: true,
    locked: false,
    suspended: false,
    exactCount: Number(d.exact_count),
    items: d.matches.slice(0, MATCH_LIMIT).map((m) => ({
      criteriaId: String(m.criteria_id),
      customerId: String(m.customer_id),
      customerName: String(m.customer_name ?? getT(ESLESMELER)('musteri')),
      kind: m.kind as 'exact' | 'near',
      checks: m.checks as MatchChecks,
      preferredHit: Number(m.preferred_hit),
      preferredTotal: Number(m.preferred_total),
      m2Basis: (m.m2_basis as 'gross' | 'net' | null) ?? null,
      budgetGap: num(m.budget_gap),
    })),
  };
}
