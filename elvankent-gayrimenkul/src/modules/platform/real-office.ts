import 'server-only';
import type { SessionUser } from '@/platform/auth/session';
import { isMarkedReal } from '@/platform/tenant/real-office-mark';

/**
 * Konsol › ofis › "Gerçek ofis" durumu. İşareti yazan işlem `platform_set_real_office` bekleyen pakettedir (GO); yoksa ya da
 * işaret okunamadıysa düğme gösterilmez: yanlış yönde işlem yapılmasın.
 *   fictional: ofis kurgusal diye işaretli (org.demo açık); o kayıt gerçek kişiye e-postayı engellediği için değiştirilmez
 */
export type RealOfficeState = 'unavailable' | 'unreadable' | 'fictional' | 'off' | 'on';

const NO_ORG = '00000000-0000-0000-0000-000000000000';

export async function realOfficeState(session: SessionUser, orgId: string): Promise<RealOfficeState> {
  const [probe, grant] = await Promise.all([
    // GET salt okunur işlemde çalışır ve olmayan ofisle hep reddedilir: yalnız işlemin var olup olmadığını söyler
    session.supabase.rpc('platform_set_real_office', { p_org: NO_ORG, p_slug: '-', p_real: false }, { get: true }),
    session.supabase.from('org_feature_grants').select('enabled, expires_at').eq('organization_id', orgId).eq('feature_key', 'org.demo').maybeSingle(),
  ]);
  if (probe.error?.code === 'PGRST202') return 'unavailable';
  if (grant.error) return 'unreadable';
  if (grant.data?.enabled) return 'fictional';
  return isMarkedReal(grant.data) ? 'on' : 'off';
}
