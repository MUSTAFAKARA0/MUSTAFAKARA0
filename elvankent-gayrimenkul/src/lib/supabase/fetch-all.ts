/** Supabase veri API'si istek başına en çok bu kadar satır döndürür; daha büyük bir `limit` sessizce yok sayılır */
export const API_PAGE = 1000;

/** `in (…)` süzgeci adres satırına yazılır: uzun kimlik listesi isteği reddettirir (414). Liste bu boyda parçalanır. */
export const ID_CHUNK = 100;

export function chunkIds(ids: readonly string[]): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < ids.length; i += ID_CHUNK) out.push(ids.slice(i, i + ID_CHUNK));
  return out;
}

/**
 * Sorgunun TÜM satırları, API_PAGE'lik sayfalarla. Çağıran kararlı bir sıra (`order`, en sonda tekil bir sütun) vermelidir; yoksa
 * sayfalar arasında satır yinelenebilir ya da atlanabilir. Bir sayfa okunamazsa hata döner; o ana dek okunanlar tam sayılmamalıdır.
 */
export async function fetchAll<T, E extends { message: string }>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: E | null }>,
): Promise<{ data: T[]; error: E | null }> {
  const rows: T[] = [];
  for (let from = 0; ; from += API_PAGE) {
    const { data, error } = await build(from, from + API_PAGE - 1);
    // Son sayfa tam doluysa bir sonraki istek toplamın ötesini sorar: satır yok demektir
    if (error && (error as { code?: string }).code !== 'PGRST103') return { data: rows, error };
    rows.push(...(data ?? []));
    if (!data || data.length < API_PAGE) return { data: rows, error: null };
  }
}
