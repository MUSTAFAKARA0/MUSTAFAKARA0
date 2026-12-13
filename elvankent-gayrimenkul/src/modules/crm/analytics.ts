import 'server-only';
import type { OrgContext } from '@/platform/auth/session';

/**
 * P2-E · CRM analitik. Bütün sayılar veritabanında `crm_analytics` / `crm_analytics_agents` ile, çağıranın yetkisiyle (RLS)
 * hesaplanır; bu modül yalnız dönemi çözer ve sonucu tipler. Küçük örneklem kuralı fonksiyon çıktısındadır (oran NULL).
 * Tek referans zamanı: istek başına bir kez alınan `asOf` bütün çağrılara aynen geçer.
 */

export * from './analytics-period';
import type { Period, SalesAnalytics, TeamAnalytics } from './analytics-period';

type RpcResult<T> = { data: T; error: null } | { data: null; error: 'not_installed' | 'feature_unavailable' | 'forbidden' | 'failed' };

const classify = (code: string | undefined, message: string | undefined) => {
  if (code === 'PGRST202' || code === '42883') return 'not_installed' as const;
  if (/feature_unavailable/.test(message ?? '')) return 'feature_unavailable' as const;
  if (code === '42501' || /forbidden/.test(message ?? '')) return 'forbidden' as const;
  return 'failed' as const;
};

export async function getSalesAnalytics(ctx: OrgContext, period: Period, asOf: Date, scope: 'office' | 'mine'): Promise<RpcResult<SalesAnalytics>> {
  const { data, error } = await ctx.supabase.rpc('crm_analytics', {
    p_org: ctx.org.id,
    p_from: period.from,
    p_to: period.to,
    p_as_of: asOf.toISOString(),
    p_scope: scope,
  });
  if (error) {
    const kind = classify(error.code, error.message);
    if (kind === 'failed') console.error('[analytics] crm_analytics', error.code, error.message);
    return { data: null, error: kind };
  }
  return { data: data as unknown as SalesAnalytics, error: null };
}

export async function getTeamAnalytics(ctx: OrgContext, period: Period, asOf: Date): Promise<RpcResult<TeamAnalytics>> {
  const { data, error } = await ctx.supabase.rpc('crm_analytics_agents', {
    p_org: ctx.org.id,
    p_from: period.from,
    p_to: period.to,
    p_as_of: asOf.toISOString(),
  });
  if (error) {
    const kind = classify(error.code, error.message);
    if (kind === 'failed') console.error('[analytics] crm_analytics_agents', error.code, error.message);
    return { data: null, error: kind };
  }
  return { data: data as unknown as TeamAnalytics, error: null };
}

/** Ekip sekmesi ve CSV: Kurumsal paket + sahip / yönetici (veritabanı ayrıca users.manage ister) */
export const canSeeTeam = (ctx: Pick<OrgContext, 'can' | 'hasFeature'>) => ctx.hasFeature('analytics.agent_performance') && ctx.can('users.manage');
export const canExportTeam = (ctx: Pick<OrgContext, 'can' | 'hasFeature'>) =>
  canSeeTeam(ctx) && ctx.hasFeature('reports.team') && ctx.hasFeature('export.advanced') && ctx.can('data.export');
