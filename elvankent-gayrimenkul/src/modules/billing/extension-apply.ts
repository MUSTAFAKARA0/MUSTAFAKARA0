/**
 * Elle dönem uzatmayı türüyle ("ücretsiz" / "havaleyle ödendi") uygular. Türü taşıyan fonksiyon (bekleyen geçiş UT:
 * supabase/pending/20270618000001_extension_type.sql) varsa uzatma ve tür tek işlemde yazılır. Yoksa uzatma eski fonksiyonla yapılır,
 * tür olay kimliğiyle işlem kaydına yazılır; bu ikinci adım başarısız olabilir ve `saved` bunu söyler (sessizce kaybolmaz).
 * Saf modül: istemci ve kayıt yazıcı dışarıdan verilir.
 */
import type { ExtensionType, ExtensionTypeSaved } from '@/modules/billing/manual-extension';

/** İşlem kaydına yazılan bağ: hangi uzatma, hangi tür */
export type ExtensionTypeRecord = { event_id: string; extension_type: ExtensionType };

interface RpcResult {
  data: unknown;
  error: { code?: string; message: string } | null;
}
export interface ExtensionInput {
  orgId: string;
  periodEnd: string;
  type: ExtensionType;
  note: string | null;
}
/** Supabase istemcisi (yalnız rpc) */
export interface ExtensionClient {
  rpc: (...args: never[]) => unknown;
}

export async function applyExtension(
  client: ExtensionClient,
  record: (entry: ExtensionTypeRecord) => Promise<boolean>,
  input: ExtensionInput,
): Promise<RpcResult & { saved: ExtensionTypeSaved | null }> {
  const rpc = (fn: string, args: Record<string, string>) => (client as unknown as { rpc: (fn: string, args: Record<string, string>) => PromiseLike<RpcResult> }).rpc(fn, args);
  const args = { p_org: input.orgId, p_period_end: input.periodEnd };
  const note = input.note ? { p_note: input.note } : null;
  const applied = (r: RpcResult) => !r.error && (r.data as { result?: unknown } | null)?.result === 'applied';

  const typed = await rpc('platform_extend_subscription_typed', { ...args, p_type: input.type, ...note });
  if (typed.error?.code !== 'PGRST202') return { ...typed, saved: applied(typed) ? 'row' : null };

  const old = await rpc('platform_extend_subscription', { ...args, ...note });
  if (!applied(old)) return { ...old, saved: null };
  const eventId = (old.data as { event_id?: unknown }).event_id;
  if (typeof eventId !== 'string') return { ...old, saved: 'none' };
  const entry: ExtensionTypeRecord = { event_id: eventId, extension_type: input.type };
  return { ...old, saved: (await record(entry)) || (await record(entry)) ? 'audit' : 'none' };
}
