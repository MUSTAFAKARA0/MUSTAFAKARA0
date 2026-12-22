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
type GetRpc = { rpc: (fn: string, args: Record<string, string>, options: { get: true }) => PromiseLike<{ error: { code?: string } | null }> };

async function exists(client: ProbeClient, fn: string, args: Record<string, string>): Promise<boolean> {
  const { error } = await (client as unknown as GetRpc).rpc(fn, args, { get: true });
  return error?.code !== 'PGRST202';
}

/** PX · elle dönem uzatma (platform_extend_subscription) */
export const extensionAvailable = (client: ProbeClient) => exists(client, 'platform_extend_subscription', { p_org: NO_ORG, p_period_end: PAST });

/** H · deneme bitişini belirleme (platform_set_trial_end) */
export const trialEndAvailable = (client: ProbeClient) => exists(client, 'platform_set_trial_end', { p_org: NO_ORG, p_ends_at: PAST });
