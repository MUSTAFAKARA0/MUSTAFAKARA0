/**
 * Bekleyen migration'la gelen konsol fonksiyonlarının varlığı. Yoklama her zaman reddedilen bağımsız değişkenlerle ve GET ile
 * yapılır: PostgREST GET çağrısını SALT OKUNUR işlemde çalıştırır, yani fonksiyon varsa bile hiçbir satır yazılamaz.
 * Yalnız PGRST202 (fonksiyon yok) "yok" sayılır; diğer her hata (yetki, geçersiz değer) fonksiyonun var olduğunu gösterir ya da
 * geçicidir, asıl karar işlem anında veritabanındadır.
 */
const NO_ORG = '00000000-0000-0000-0000-000000000000';
const PAST = '2000-01-01T00:00:00Z';

/** Supabase istemcisi (türlü imzası sürüme göre değişir; burada yalnız rpc kullanılır) */
export interface ProbeClient {
  rpc: (...args: never[]) => unknown;
}
type GetRpc = { rpc: (fn: string, args: Record<string, string | boolean>, options: { get: true }) => PromiseLike<{ error: { code?: string } | null }> };

async function exists(client: ProbeClient, fn: string, args: Record<string, string | boolean>): Promise<boolean> {
  const { error } = await (client as unknown as GetRpc).rpc(fn, args, { get: true });
  return error?.code !== 'PGRST202';
}

/** PX · elle dönem uzatma (platform_extend_subscription) */
export const extensionAvailable = (client: ProbeClient) => exists(client, 'platform_extend_subscription', { p_org: NO_ORG, p_period_end: PAST });

/** UT · uzatmanın türünü ödeme satırına yazan fonksiyon (platform_extend_subscription_typed) */
export const extensionTypeAvailable = (client: ProbeClient) => exists(client, 'platform_extend_subscription_typed', { p_org: NO_ORG, p_period_end: PAST, p_type: '-' });

/** IK · dönemi ileri alan plan / deneme işlemi ve havale iadesi (platform_set_org_plan_typed) */
export const periodPathsAvailable = (client: ProbeClient) => exists(client, 'platform_set_org_plan_typed', { p_org: NO_ORG, p_plan: '-', p_status: 'active', p_renewal_at: PAST });

/** TP · denemede paket değişikliği (platform_change_trial_plan) */
export const trialPlanChangeAvailable = (client: ProbeClient) =>
  exists(client, 'platform_change_trial_plan', { p_org: NO_ORG, p_plan: '-', p_expected_plan: '-', p_expected_trial_end: PAST });

/** SO · "yalnız site ve ilan" kipi (platform_set_site_only) */
export const siteOnlyAvailable = (client: ProbeClient) => exists(client, 'platform_set_site_only', { p_org: NO_ORG, p_enabled: false });
