import { trCevirici, type T } from '@/i18n/cekirdek';
import { DISA_AKTARMA } from '@/i18n/tr/panel/disa-aktarma';
import { formatNumber } from '@/lib/format';
import { toCsv } from './csv';

/**
 * Tek dosyadaki en çok kayıt. Satırlar önce belleğe alınır (yarıda kalan okuma yarım dosya değil hata olur; denetim kaydına gerçek
 * sayı yazılır), sonra parça parça gönderilir. Kayıt sınırı işlev belleğini, süre bütçesi 60 sn'lik işlev süresini korur; biri
 * aşılırsa dosya eksik olduğunu adında ve içinde söyler.
 */
export const EXPORT_MAX_ROWS = 50_000;
const READ_BUDGET_MS = 40_000;
const PAGE = 1000;
const CHUNK_BYTES = 64 * 1024;

export type ExportRow = Record<string, unknown>;
export interface Cursor {
  created_at: string;
  id: string;
}

interface PageQuery<Q> {
  lte(column: 'created_at', value: string): Q;
  or(filters: string): Q;
  order(column: 'created_at' | 'id', options?: { ascending: boolean }): Q;
  limit(count: number): Q;
}

/**
 * En yeni önce, son okunan satırdan sonrası. Atlama sayısı (offset) kullanılmaz: derin sayfada her seferinde baştan okunur ve okuma
 * sürerken silinen bir kayıt başka bir kaydın atlanmasına yol açar.
 */
export function afterRow<Q extends PageQuery<Q>>(query: Q, after: Cursor | null, limit: number): Q {
  const page = after ? query.lte('created_at', after.created_at).or(`created_at.lt."${after.created_at}",id.gt.${after.id}`) : query;
  return page.order('created_at', { ascending: false }).order('id').limit(limit);
}

export async function loadExportRows<T extends Cursor>(
  load: (after: Cursor | null, limit: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  now: () => number = Date.now,
): Promise<{ rows: T[]; truncated: boolean }> {
  const rows: T[] = [];
  const started = now();
  for (;;) {
    // Kayıt sınırı ya da süre bütçesi dolunca tek satır sorulur: gerçekten daha fazlası var mı
    const stop = rows.length >= EXPORT_MAX_ROWS || (rows.length > 0 && now() - started >= READ_BUDGET_MS);
    const { data, error } = await load(rows.at(-1) ?? null, stop ? 1 : PAGE);
    if (error) throw new Error(error.message);
    if (stop) return { rows, truncated: Boolean(data?.length) };
    for (const r of data ?? []) rows.push(r);
    if (!data || data.length < PAGE) return { rows, truncated: false };
  }
}

/** Parça parça gövde: sunucusuz işlevlerde tek parça yanıtın boyu sınırlıdır (birkaç MB), akışınki değildir */
function streamText(text: string): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  let at = 0;
  return new ReadableStream({
    pull(controller) {
      if (at < bytes.length) controller.enqueue(bytes.subarray(at, (at += CHUNK_BYTES)));
      else controller.close();
    },
  });
}

export function exportFile(o: { entity: string; columns: { key: string; label: string }[]; format: 'csv' | 'json'; base: string; rows: ExportRow[]; truncated: boolean; t?: T<typeof DISA_AKTARMA.tr> }): {
  filename: string;
  body: ReadableStream<Uint8Array>;
} {
  const { rows, columns, truncated, t = trCevirici(DISA_AKTARMA) } = o;
  // i18n-disi: dosya adı
  const filename = `${o.base}${truncated ? `-EKSIK-ilk-${rows.length}-kayit` : ''}.${o.format}`;
  const warning = t('eksik', { n: formatNumber(rows.length, t.locale) });
  if (o.format === 'csv') return { filename, body: streamText(toCsv(columns, rows) + (truncated ? `${warning}\r\n` : '')) };
  const list = rows.map((r) => Object.fromEntries(columns.map((c) => [c.key, r[c.key] ?? null])));
  return {
    filename,
    body: streamText(JSON.stringify({ entity: o.entity, exported_at: new Date().toISOString(), count: list.length, ...(truncated ? { truncated, warning } : {}), rows: list }, null, 2)),
  };
}
