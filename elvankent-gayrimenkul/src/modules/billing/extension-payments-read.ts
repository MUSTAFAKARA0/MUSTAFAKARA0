import { parseExtensionType } from '@/modules/billing/manual-extension';

interface Row {
  id: string;
  created_at: string;
  extension_type?: string | null;
  amount: number | null;
  currency: string | null;
  paid_on?: string | null;
}
/** extension_payments satırı: uzatmanın geçerli değeri */
export interface CurrentPayment {
  id: string;
  extension_type: string | null;
  amount: number | null;
  currency: string | null;
  paid_on: string | null;
  corrections: number;
}
interface PaymentsQuery extends PromiseLike<{ data: CurrentPayment[] | null; error: { code?: string } | null }> {
  gte: (column: string, value: string) => PaymentsQuery;
}

/**
 * Elle uzatmaların GEÇERLİ türü, tutarı ve ödeme günü (bekleyen geçiş UT). Özgün satır düzeltilince değişmez; geçerli değeri veritabanı
 * verir: süper yöneticiye hepsi (`orgId` null olabilir), ofis sahibine yalnız kendi ofisi. Okunamazsa `failed` döner ve türlü
 * satırların türü ile tutarı boş bırakılır: düzeltilmiş bir kayıt eski hâliyle doğruymuş gibi gösterilmez.
 */
export async function withExtensionPayments<T extends Row>(
  client: { rpc: (...args: never[]) => unknown },
  rows: T[],
  orgId: string | null,
): Promise<{ rows: (T & { corrections: number })[]; failed: boolean }> {
  const typed = rows.filter((r) => parseExtensionType(r.extension_type));
  if (!typed.length) return { rows: rows.map((r) => ({ ...r, corrections: 0 })), failed: false };
  const oldest = typed.reduce((a, r) => (r.created_at < a ? r.created_at : a), typed[0].created_at);
  const { data, error } = await (client as unknown as { rpc: (fn: string, args: Record<string, string>) => PaymentsQuery }).rpc('extension_payments', orgId ? { p_org: orgId } : {}).gte('created_at', oldest);
  const current = new Map((data ?? []).map((c) => [c.id, c]));
  const failed = Boolean(error) || typed.some((r) => !current.has(r.id));
  return {
    failed,
    rows: rows.map((r) => {
      if (!parseExtensionType(r.extension_type)) return { ...r, corrections: 0 };
      const c = current.get(r.id);
      if (!c) return { ...r, extension_type: null, amount: null, currency: null, paid_on: null, corrections: 0 };
      return { ...r, extension_type: c.extension_type, amount: c.amount, currency: c.currency, paid_on: c.paid_on, corrections: c.corrections };
    }),
  };
}
