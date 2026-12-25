import 'server-only';
import { chunkIds } from '@/lib/supabase/fetch-all';
import type { DB } from '@/lib/supabase/server';
import { isClosedStatus, type ClosedRow } from '@/modules/properties/closed-day';

/**
 * Satılmış / kiralanmış satırlara satış günü eklenir. Sütun bekleyen geçişle gelir (20270620000001); liste sorgularına yazılsaydı
 * uygulanmamış şemada bütün listeler hata verirdi. Yalnız gereken satırlar için ayrı okunur; sütun yoksa satırlar değişmeden döner ve
 * kural işlemez. Başka bir hatada gün bilinmiyor sayılır: ilan sitede gösterilmez.
 */
export async function withClosedOn<T extends { id: string; status: string }>(db: DB, orgId: string, rows: T[]): Promise<(T & ClosedRow)[]> {
  const ids = rows.filter((r) => isClosedStatus(r.status)).map((r) => r.id);
  if (!ids.length) return rows;
  const byId = new Map<string, Pick<ClosedRow, 'closed_on' | 'status_changed_at'>>();
  for (const part of chunkIds(ids)) {
    const { data, error } = await db.from('properties').select('id, closed_on, status_changed_at').eq('organization_id', orgId).in('id', part);
    if (error?.code === '42703') return rows;
    if (error) console.error('[ilan] satış günü okunamadı', error.code);
    for (const r of data ?? []) byId.set(r.id, { closed_on: r.closed_on, status_changed_at: r.status_changed_at });
  }
  return rows.map((r) => (isClosedStatus(r.status) ? { ...r, ...(byId.get(r.id) ?? { closed_on: null, status_changed_at: null }) } : r));
}
