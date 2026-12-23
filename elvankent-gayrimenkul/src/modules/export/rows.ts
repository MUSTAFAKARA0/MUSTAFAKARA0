import { toCsv } from './csv';

/**
 * Tek dosyadaki en çok kayıt. Satırlar önce belleğe alınır (yarıda kalan okuma yarım dosya değil hata olur; denetim kaydına gerçek
 * sayı yazılır), sonra parça parça gönderilir. Sınır işlev belleğini ve 60 sn süreyi korur; aşılırsa dosya bunu açıkça söyler.
 */
export const EXPORT_MAX_ROWS = 50_000;
const PAGE = 1000;
const CHUNK_BYTES = 64 * 1024;

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;
export type ExportRow = Record<string, unknown>;

export async function loadExportRows<T>(load: (from: number, to: number) => Page<T>): Promise<{ rows: T[]; truncated: boolean }> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    // Sınır dolunca tek satır sorulur: gerçekten daha fazlası var mı
    const last = from >= EXPORT_MAX_ROWS;
    const { data, error } = await load(from, last ? from : from + PAGE - 1);
    if (error) throw new Error(error.message);
    if (last) return { rows, truncated: Boolean(data?.length) };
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

export function exportFile(o: { entity: string; columns: { key: string; label: string }[]; format: 'csv' | 'json'; base: string; rows: ExportRow[]; truncated: boolean }): {
  filename: string;
  body: ReadableStream<Uint8Array>;
} {
  const { rows, columns, truncated } = o;
  const filename = `${o.base}${truncated ? `-EKSIK-ilk-${rows.length}-kayit` : ''}.${o.format}`;
  const warning = `UYARI: Bu dosya eksiktir. En yeni ${rows.length.toLocaleString('tr-TR')} kayıt yazıldı, daha eski kayıtlar dosyada yok.`;
  if (o.format === 'csv') return { filename, body: streamText(toCsv(columns, rows) + (truncated ? `${warning}\r\n` : '')) };
  const list = rows.map((r) => Object.fromEntries(columns.map((c) => [c.key, r[c.key] ?? null])));
  return {
    filename,
    body: streamText(JSON.stringify({ entity: o.entity, exported_at: new Date().toISOString(), count: list.length, ...(truncated ? { truncated, warning } : {}), rows: list }, null, 2)),
  };
}
