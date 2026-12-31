import 'server-only';
import type { OrgContext } from '@/platform/auth/session';

/**
 * P5-1 · Talep Radar (okuma). Bütün sayılar veritabanında `crm_radar` / `crm_radar_trend` ile, çağıranın yetkisiyle (RLS)
 * hesaplanır; k-anonimlik (k = 5) ve küçük örneklem kuralı fonksiyon çıktısındadır. Bu modül hiçbir şey yazmaz ve müşteri
 * verisi okumaz. Günlüğe yalnız hata kodu yazılır (süzgeç ve sonuç yazılmaz).
 *
 * Sıra (P5-2 sekmesi): önce RPC çağrılır; `not_installed` → "güncelleme uygulandığında" kartı, sonra paket / yetki durumu.
 */

export * from './radar-shared';
import type { RadarFilters, RadarGap, RadarSnapshot, RadarTrend } from './radar-shared';
import { getCrmMode } from './customers';
import { RADAR_LIST_PAGE_SIZE } from './radar-list';
import { RADAR_GAP_CACHE_MAX, RADAR_GAP_CACHE_TTL_MS, TtlPromiseCache, radarGapCacheKey } from './radar-cache';

/** too_broad yalnız boşluk (crm_radar_gap): seçim Match hesabı için çok geniş — daha dar bölge ya da kendi müşterileri */
export type RadarError =
  | 'not_installed'
  | 'feature_unavailable'
  | 'forbidden'
  | 'subscription_suspended'
  | 'invalid_filter'
  | 'invalid_range'
  | 'too_broad'
  | 'failed';

export type RadarResult<T> = { data: T; error: null } | { data: null; error: RadarError };

export function classifyRadarError(code: string | undefined, message: string | undefined): RadarError {
  const m = message ?? '';
  if (code === 'PGRST202' || code === '42883') return 'not_installed';
  if (/feature_unavailable/.test(m)) return 'feature_unavailable';
  if (/subscription_suspended/.test(m)) return 'subscription_suspended';
  if (/invalid_filter/.test(m)) return 'invalid_filter';
  if (/invalid_range/.test(m)) return 'invalid_range';
  if (/too_broad/.test(m)) return 'too_broad';
  if (code === '42501' || /forbidden/.test(m)) return 'forbidden';
  return 'failed';
}

export async function getDemandRadar(ctx: OrgContext, filters: RadarFilters): Promise<RadarResult<RadarSnapshot>> {
  const { data, error } = await ctx.supabase.rpc('crm_radar', { p_org: ctx.org.id, p_filters: filters });
  if (error) {
    const kind = classifyRadarError(error.code, error.message);
    if (kind === 'failed') console.error('[radar] crm_radar', error.code);
    return { data: null, error: kind };
  }
  return { data: data as unknown as RadarSnapshot, error: null };
}

/** Eğilim: dönem [from, to] (İstanbul günü, en çok 366 gün), tek referans zamanı asOf */
export async function getDemandTrend(
  ctx: OrgContext,
  period: { from: string; to: string },
  asOf: Date,
  filters: Omit<RadarFilters, 'currency'>,
): Promise<RadarResult<RadarTrend>> {
  const { data, error } = await ctx.supabase.rpc('crm_radar_trend', {
    p_org: ctx.org.id,
    p_from: period.from,
    p_to: period.to,
    p_as_of: asOf.toISOString(),
    p_filters: filters,
  });
  if (error) {
    const kind = classifyRadarError(error.code, error.message);
    if (kind === 'failed') console.error('[radar] crm_radar_trend', error.code);
    return { data: null, error: kind };
  }
  return { data: data as unknown as RadarTrend, error: null };
}

/**
 * P5-3 · Boşluk (karşılanmamış talep, M-14) ve en çok aranan ilanlar (M-15). Ayrı RPC: sekmenin geri kalanından bağımsız
 * yüklenir; hata yalnız bu bölümü etkiler. Veritabanı ayrıca KARAYS Match paketini (match.core) ister: Radar'ı gören ama
 * Match'i olmayan ofiste feature_unavailable döner. Süzgeçte para birimi kullanılmaz (bütçe denetimi Match kuralındadır).
 * Sonuç kullanıcı + ofis + rol + süzgeç anahtarıyla 60 sn saklanır (radar-cache.ts); hata saklanmaz.
 */
const gapCache = new TtlPromiseCache<RadarResult<RadarGap>>(RADAR_GAP_CACHE_TTL_MS, RADAR_GAP_CACHE_MAX);

export async function getDemandGap(ctx: OrgContext, filters: RadarFilters): Promise<RadarResult<RadarGap>> {
  const compute = async (): Promise<RadarResult<RadarGap>> => {
    const { data, error } = await ctx.supabase.rpc('crm_radar_gap', { p_org: ctx.org.id, p_filters: filters });
    if (error) {
      const kind = classifyRadarError(error.code, error.message);
      if (kind === 'failed') console.error('[radar] crm_radar_gap', error.code);
      return { data: null, error: kind } as const;
    }
    return { data: data as unknown as RadarGap, error: null } as const;
  };
  // match.core paketi artık görünmüyorsa önbellekten SUNULMAZ: karar her seferinde veritabanı kapısına bırakılır
  if (!ctx.hasFeature('match.core')) return compute();
  // Kullanıcıya özel 60 sn önbellek: iki boşluk bölümü ve yenileme aynı hesabı kullanır; başka kullanıcıya asla verilmez.
  // Anahtarda rol ve danışman görünürlük kapsamı (agent_scope) da var: kapsam değişince eski sonuç kullanılmaz.
  const mode = await getCrmMode(ctx);
  const key = radarGapCacheKey(ctx.user.id, ctx.org.id, `${ctx.role}/${mode.scope}`, filters);
  return gapCache.get(key, compute, (r) => r.error === null);
}

/**
 * Radar sayısından listeye: fonksiyon (crm_radar_customers) kurulu mu. Hücresiz çağrı yalnız kapıyı denetler, hesap yapmaz. Kurulu
 * değilse sayılar eskisi gibi bağlantısız görünür. "Kurulu" yanıtı süreç boyunca saklanır; "yok" yanıtı saklanmaz.
 */
let listInstalled = false;
export async function canListRadarCustomers(ctx: OrgContext): Promise<boolean> {
  if (!ctx.hasFeature('crm.customers')) return false;
  if (listInstalled) return true;
  const { error } = await ctx.supabase.rpc('crm_radar_customers', { p_org: ctx.org.id, p_filters: {} });
  if (!error) listInstalled = true;
  return !error;
}

/** Tek hücreyi oluşturan müşteriler: toplam + istenen sayfanın kimlikleri (çağıranın RLS'iyle; süzgeç ve kimlik günlüğe yazılmaz) */
export async function getRadarCustomers(
  ctx: OrgContext,
  filters: RadarFilters,
  cell: string,
  period: { from: string; to: string } | null,
  page: number,
): Promise<RadarResult<{ total: number; ids: string[] }>> {
  const { data, error } = await ctx.supabase.rpc('crm_radar_customers', {
    p_org: ctx.org.id,
    p_filters: filters,
    p_cell: cell,
    ...(period ? { p_from: period.from, p_to: period.to } : {}),
    p_limit: RADAR_LIST_PAGE_SIZE,
    p_offset: (page - 1) * RADAR_LIST_PAGE_SIZE,
  });
  if (error) {
    const kind = classifyRadarError(error.code, error.message);
    if (kind === 'failed') console.error('[radar] crm_radar_customers', error.code);
    return { data: null, error: kind };
  }
  return { data: data as unknown as { total: number; ids: string[] }, error: null };
}

/** Sekme görünürlüğü (P5-2): paket + izinler. Veritabanı ayrıca leads.read + analytics.read + askı denetler. */
export const canSeeDemandRadar = (ctx: Pick<OrgContext, 'can' | 'hasFeature'>) =>
  ctx.hasFeature('analytics.demand') && ctx.can('leads.read') && ctx.can('analytics.read');

/** CSV (P5-2): Radar görünürlüğü + gelişmiş dışa aktarma paketi + data.export izni (sahip / yönetici) */
export const canExportDemandRadar = (ctx: Pick<OrgContext, 'can' | 'hasFeature'>) =>
  canSeeDemandRadar(ctx) && ctx.hasFeature('export.advanced') && ctx.can('data.export');
