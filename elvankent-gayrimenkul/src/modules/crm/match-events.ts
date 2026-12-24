import 'server-only';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { ESLESMELER } from '@/i18n/tr/panel/eslesmeler';
import { fetchAll } from '@/lib/supabase/fetch-all';
import type { OrgContext } from '@/platform/auth/session';

/**
 * P3-2 · KARAYS Match olayları (okuma). Olaylar veritabanında tetikleyicilerle üretilir; bu modül yalnız çağıranın
 * yetkisiyle (RLS) okur. Görünürlük P2-A kapsamına bağlıdır. Paket: match.core (Profesyonel, Kurumsal).
 * Fonksiyon yoksa (bekleyen dosya uygulanmamış, eski şema) `available: false` — ekran işaret düğmelerini göstermez.
 */
export type MatchTab = 'new' | 'forwarded' | 'dismissed' | 'stale';
export const MATCH_TABS: MatchTab[] = ['new', 'forwarded', 'dismissed', 'stale'];
/** Türkçe adlar; başka dil: getT(ESLESMELER)(`durum.${sekme}`) */
export const MATCH_TAB_LABELS: Record<MatchTab, string> = etiketHaritasi(ESLESMELER, 'durum');

export interface MatchEventItem {
  id: string;
  criteriaId: string;
  propertyId: string;
  customerId: string;
  customerName: string;
  referenceNo: string;
  propertyTitle: string;
  price: number | null;
  currency: string;
  priceAtMatch: number | null;
  live: boolean;
  status: 'new' | 'forwarded' | 'dismissed';
  statusAt: string | null;
  version: number;
  firstMatchedAt: string;
  reappearedAt: string | null;
  staleAt: string | null;
}

export interface MatchInbox {
  available: boolean;
  locked: boolean;
  /** Askıdaki abonelik: eşleştirme kapalı (boş liste "eşleşme yok" diye gösterilmez) */
  suspended: boolean;
  /** Sekmedeki kayıt sayısı gösterilen satırdan fazlaysa (en çok 100 satır) */
  truncated: boolean;
  counts: Record<MatchTab, number>;
  items: MatchEventItem[];
}

const LEGACY = new Set(['PGRST202', '42883']);
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const zero: Record<MatchTab, number> = { new: 0, forwarded: 0, dismissed: 0, stale: 0 };
const LIMIT = 100;

export const isMatchTab = (v: unknown): v is MatchTab => typeof v === 'string' && (MATCH_TABS as string[]).includes(v);

export async function getMatchInbox(ctx: OrgContext, tab: MatchTab): Promise<MatchInbox> {
  const base = { available: true, locked: false, suspended: false, truncated: false, counts: zero, items: [] as MatchEventItem[] };
  if (!ctx.hasFeature('match.core')) return { ...base, locked: true };
  const [inbox, ent] = await Promise.all([
    ctx.supabase.rpc('crm_match_inbox', { p_tab: tab, p_limit: LIMIT }),
    ctx.supabase.rpc('org_entitlement', { p_org: ctx.org.id }),
  ]);
  const { data, error } = inbox;
  if (error) {
    if (LEGACY.has(error.code ?? '')) return { ...base, available: false };
    throw error;
  }
  if (!ent.error && ent.data?.[0]?.phase === 'suspended') return { ...base, suspended: true };
  const d = (data ?? {}) as { counts?: Partial<Record<MatchTab, number>>; items?: Record<string, unknown>[] };
  const counts = { ...zero, ...(d.counts ?? {}) };
  const rows = d.items ?? [];
  return {
    ...base,
    counts,
    truncated: counts[tab] > rows.length,
    items: rows.map((r) => ({
      id: String(r.id),
      criteriaId: String(r.criteria_id),
      propertyId: String(r.property_id),
      customerId: String(r.customer_id),
      customerName: String(r.customer_name ?? ''),
      referenceNo: String(r.reference_no ?? ''),
      propertyTitle: String(r.property_title ?? ''),
      price: num(r.price),
      currency: String(r.currency ?? 'TRY'),
      priceAtMatch: num(r.price_at_match),
      live: Boolean(r.live),
      status: r.status as MatchEventItem['status'],
      statusAt: (r.status_at as string | null) ?? null,
      version: Number(r.version),
      firstMatchedAt: String(r.first_matched_at),
      reappearedAt: (r.reappeared_at as string | null) ?? null,
      staleAt: (r.stale_at as string | null) ?? null,
    })),
  };
}

/** Bugün kartı: canlı "yeni" eşleşme sayısı; paket / şema yoksa null (kart gösterilmez) */
export async function getMatchNewCount(ctx: OrgContext): Promise<number | null> {
  if (!ctx.hasFeature('match.core')) return null;
  const { data, error } = await ctx.supabase.rpc('crm_match_new_count');
  if (error) {
    // Eski şema: kart gösterilmez. Başka hata: kart yine gizlenir ama iz bırakılır (kişisel veri yok)
    if (!LEGACY.has(error.code ?? '')) console.warn(JSON.stringify({ event: 'match_new_count_failed', code: error.code ?? null }));
    return null;
  }
  return Number(data ?? 0);
}

/** P3-1 listelerinde işaret durumu: kriter–ilan çiftine göre (satır yoksa işaret yok, sürüm 0) */
export async function getMatchMarks(
  ctx: OrgContext,
  criteriaIds: string[],
): Promise<Map<string, { status: MatchEventItem['status']; version: number }> | null> {
  if (!ctx.hasFeature('match.core') || criteriaIds.length === 0) return null;
  const { data, error } = await fetchAll((from, to) =>
    ctx.supabase.from('match_events').select('criteria_id, property_id, status, version').in('criteria_id', criteriaIds).order('id').range(from, to),
  );
  if (error) {
    // Tablo yok (eski şema, 42P01): düğmeler gösterilmez. Başka hata: düğmeler yine gizlenir, iz bırakılır
    if (error.code !== '42P01' && error.code !== 'PGRST205') console.warn(JSON.stringify({ event: 'match_marks_failed', code: error.code ?? null }));
    return null;
  }
  return new Map(data.map((r) => [`${r.criteria_id}:${r.property_id}`, { status: r.status as MatchEventItem['status'], version: r.version }]));
}
