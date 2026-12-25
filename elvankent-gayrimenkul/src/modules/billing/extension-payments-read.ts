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
  /** Düzeltme sayısı; ofis sahibine null döner */
  corrections: number | null;
}
interface PaymentsQuery extends PromiseLike<{ data: CurrentPayment[] | null; error: { code?: string } | null }> {
  gte: (column: string, value: string) => PaymentsQuery;
}

/**
 * Elle uzatmaların GEÇERLİ türü, tutarı ve ödeme günü (bekleyen geçiş UT). Özgün satır düzeltilince değişmez; geçerli değeri veritabanı
 * verir (yalnız konsol; `orgId` null olabilir). Okunamazsa `failed` döner ve türlü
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
      return { ...r, extension_type: c.extension_type, amount: c.amount, currency: c.currency, paid_on: c.paid_on, corrections: c.corrections ?? 0 };
    }),
  };
}

/** Ofisin ödeme geçmişinde bir satır: uzatmada yalnız geçerli değer vardır */
export interface OfficePayment {
  id: string;
  created_at: string;
  occurred_at: string | null;
  period_end: string | null;
  kind: string | null;
  status: string;
  provider: string;
  provider_event_id: string;
  extension_type?: string | null;
  amount: number | null;
  currency: string | null;
  paid_on?: string | null;
}
type OfficeExtension = Omit<CurrentPayment, 'corrections'> & Pick<OfficePayment, 'created_at' | 'occurred_at' | 'period_end'>;
interface OfficeQuery extends PromiseLike<{ data: OfficeExtension[] | null; error: { code?: string } | null }> {
  order: (column: string, options: { ascending: boolean }) => OfficeQuery;
  limit: (count: number) => OfficeQuery;
}

/**
 * Ofis sahibinin ödeme geçmişi. Türü yazılı uzatma satırı ofise kapalıdır (özgün, düzeltilmiş olabilecek değeri ve yazanı taşır);
 * geçerli değeri extension_payments verir. Geçiş uygulanmamışsa (PGRST202) türü yazılı satır da yoktur; başka hata `failed` döner.
 */
export async function officePayments(client: { rpc: (...args: never[]) => unknown }, rows: OfficePayment[], orgId: string, limit: number): Promise<{ rows: OfficePayment[]; failed: boolean }> {
  const rpc = client as unknown as { rpc: (fn: string, args: Record<string, string>) => OfficeQuery };
  const { data, error } = await rpc.rpc('extension_payments', { p_org: orgId }).order('created_at', { ascending: false }).limit(limit);
  const extensions = (data ?? []).map((e): OfficePayment => ({
    id: e.id,
    created_at: e.created_at,
    occurred_at: e.occurred_at,
    period_end: e.period_end,
    kind: 'payment_succeeded',
    status: 'succeeded',
    provider: 'manual',
    provider_event_id: `manual-ext-${e.id}`,
    extension_type: e.extension_type,
    amount: e.amount,
    currency: e.currency,
    paid_on: e.paid_on,
  }));
  const merged = [...rows.filter((r) => !parseExtensionType(r.extension_type)), ...extensions];
  merged.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return { rows: merged.slice(0, limit), failed: Boolean(error) && error?.code !== 'PGRST202' };
}
