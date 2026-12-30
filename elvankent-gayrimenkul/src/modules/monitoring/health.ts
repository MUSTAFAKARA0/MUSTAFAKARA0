/**
 * Sağlık denetimleri (saf; bağımlılıklar dışarıdan verilir). Sonuç yalnız "ok" / "error"dır: hata iletisi, anahtar,
 * kova adı ya da sürüm döndürülmez.
 */
export type CheckState = 'ok' | 'error';
/** Hatayı `error` alanında döndüren (Supabase) ya da fırlatan denetim */
type Check = () => PromiseLike<{ error: unknown }>;

export const HEALTH_TIMEOUT_MS = 3_000;

export async function runCheck(check: Check, ms = HEALTH_TIMEOUT_MS): Promise<CheckState> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<{ error: unknown }>((resolve) => {
    timer = setTimeout(() => resolve({ error: 'timeout' }), ms);
  });
  try {
    const { error } = await Promise.race([Promise.resolve().then(check), late]);
    return error ? 'error' : 'ok';
  } catch {
    return 'error';
  } finally {
    clearTimeout(timer);
  }
}

/** Denetimler birbirinden bağımsız ve aynı anda çalışır; biri bozuksa ötekilerin sonucu yine görünür */
export async function runChecks<K extends string>(checks: Record<K, Check>, ms?: number): Promise<{ ok: boolean; checks: Record<K, CheckState> }> {
  const names = Object.keys(checks) as K[];
  const states = await Promise.all(names.map((name) => runCheck(checks[name], ms)));
  return { ok: states.every((s) => s === 'ok'), checks: Object.fromEntries(names.map((name, i) => [name, states[i]])) as Record<K, CheckState> };
}

/** `load` sonucunu `ms` boyunca saklar (sunucu örneği başına); aynı anda gelen istekler tek çalışmayı bekler */
export function cachedFor<T>(ms: number, load: () => Promise<T>, now: () => number = Date.now): () => Promise<T> {
  let entry: { at: number; value: Promise<T> } | null = null;
  return () => {
    if (!entry || now() - entry.at >= ms) entry = { at: now(), value: load() };
    return entry.value;
  };
}
