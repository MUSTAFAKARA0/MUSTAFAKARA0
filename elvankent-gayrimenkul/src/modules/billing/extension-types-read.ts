import { parseExtensionType, type ExtensionType } from '@/modules/billing/manual-extension';
import { isManualExtension } from '@/modules/billing/payment-admin';

interface Row {
  organization_id: string;
  provider: string;
  provider_event_id: string;
  extension_type?: string | null;
}
type AuditRow = { organization_id: string | null; metadata: unknown };
interface AuditQuery {
  eq: (column: string, value: string) => AuditQuery;
  in: (column: string, values: string[]) => AuditQuery;
  order: (column: string, options: { ascending: boolean }) => AuditQuery;
  limit: (n: number) => PromiseLike<{ data: AuditRow[] | null; error: unknown }>;
}

/**
 * Elle uzatmaların türü: önce satırdaki sütun (bekleyen geçiş UT), yoksa işlem kaydı. Sorgular çağıranın kendi oturumuyladır (RLS).
 * Bulunamayan, okunamayan ya da çelişen tür null kalır: ekranda tür iddiası yapılmaz.
 */
export async function fillExtensionTypes<T extends Row>(client: { from: (...args: never[]) => unknown }, rows: T[]): Promise<(T & { extension_type: ExtensionType | null })[]> {
  const missing = rows.filter((r) => isManualExtension(r) && !parseExtensionType(r.extension_type));
  const found = new Map<string, Set<ExtensionType>>();
  const key = (org: string | null, event: unknown) => `${org} ${String(event)}`;
  if (missing.length) {
    const table = (client as unknown as { from: (t: string) => { select: (c: string) => AuditQuery } }).from('audit_logs').select('organization_id, metadata');
    const { data } = await table.eq('action', 'subscription.extension_type').in('organization_id', [...new Set(missing.map((r) => r.organization_id))]).order('id', { ascending: false }).limit(1000);
    for (const a of data ?? []) {
      const m = (a.metadata ?? {}) as { event_id?: unknown; extension_type?: unknown };
      const type = parseExtensionType(m.extension_type);
      if (!type) continue;
      const k = key(a.organization_id, m.event_id);
      found.set(k, (found.get(k) ?? new Set()).add(type));
    }
  }
  return rows.map((r) => {
    if (!isManualExtension(r)) return { ...r, extension_type: null };
    const types = found.get(key(r.organization_id, r.provider_event_id));
    return { ...r, extension_type: parseExtensionType(r.extension_type) ?? (types?.size === 1 ? [...types][0] : null) };
  });
}
