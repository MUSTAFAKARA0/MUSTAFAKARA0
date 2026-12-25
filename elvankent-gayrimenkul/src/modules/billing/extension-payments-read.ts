import { parseExtensionType } from '@/modules/billing/manual-extension';
import { sumAmounts } from '@/modules/billing/refund';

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
type RefundsQuery = PromiseLike<{ data: { event_id: string; amount: number }[] | null; error: { code?: string } | null }>;
interface PaymentsQuery extends PromiseLike<{ data: CurrentPayment[] | null; error: { code?: string } | null }> {
  gte: (column: string, value: string) => PaymentsQuery;
}

/**
 * Elle uzatmaların GEÇERLİ türü, tutarı ve ödeme günü (bekleyen geçiş UT). Özgün satır düzeltilince değişmez; geçerli değeri veritabanı
 * verir (yalnız konsol; `orgId` null olabilir). Okunamazsa `failed` döner ve türlü
 * satırların türü ile tutarı boş bırakılır: düzeltilmiş bir kayıt eski hâliyle doğruymuş gibi gösterilmez.
 * `refunded`: geçerli iadelerin toplamı (bekleyen geçiş IK; yoksa iade de yoktur).
 */
export async function withExtensionPayments<T extends Row>(
  client: { rpc: (...args: never[]) => unknown },
  rows: T[],
  orgId: string | null,
): Promise<{ rows: (T & { corrections: number; refunded?: number })[]; failed: boolean }> {
  const typed = rows.filter((r) => parseExtensionType(r.extension_type));
  if (!typed.length) return { rows: rows.map((r) => ({ ...r, corrections: 0 })), failed: false };
  const oldest = typed.reduce((a, r) => (r.created_at < a ? r.created_at : a), typed[0].created_at);
  const args: Record<string, string> = orgId ? { p_org: orgId } : {};
  const [{ data, error }, refunds] = await Promise.all([
    (client as unknown as { rpc: (fn: string, args: Record<string, string>) => PaymentsQuery }).rpc('extension_payments', args).gte('created_at', oldest),
    (client as unknown as { rpc: (fn: string, args: Record<string, string>) => RefundsQuery }).rpc('extension_refunds', args),
  ]);
  const refunded = (id: string) => sumAmounts((refunds.data ?? []).filter((r) => r.event_id === id).map((r) => Number(r.amount)));
  const current = new Map((data ?? []).map((c) => [c.id, c]));
  const failed = Boolean(error) || Boolean(refunds.error && refunds.error.code !== 'PGRST202') || typed.some((r) => !current.has(r.id));
  return {
    failed,
    rows: rows.map((r) => {
      if (!parseExtensionType(r.extension_type)) return { ...r, corrections: 0 };
      const c = current.get(r.id);
      if (!c) return { ...r, extension_type: null, amount: null, currency: null, paid_on: null, corrections: 0 };
      return { ...r, extension_type: c.extension_type, amount: c.amount, currency: c.currency, paid_on: c.paid_on, corrections: c.corrections ?? 0, refunded: refunded(r.id) };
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
  /** Geçerli iadeler: yalnız tutar ve tarih */
  refunds?: { amount: number; refunded_on: string }[];
}
type OfficeExtension = Omit<CurrentPayment, 'corrections'> & Pick<OfficePayment, 'created_at' | 'occurred_at' | 'period_end'>;
interface OfficeQuery<T> extends PromiseLike<{ data: T[] | null; error: { code?: string } | null }> {
  order: (column: string, options: { ascending: boolean }) => OfficeQuery<T>;
  limit: (count: number) => OfficeQuery<T>;
}

/**
 * Ofis sahibinin ödeme geçmişi. Türü yazılı uzatma satırı ofise kapalıdır (özgün, düzeltilmiş olabilecek değeri ve yazanı taşır);
 * geçerli değeri ve iadeleri office_payments verir (bekleyen geçiş IK; yazanı olan türsüz satırlar da oradan gelir). O yoksa extension_payments
 * okunur (UT); o da yoksa (PGRST202) türü yazılı satır da yoktur. Başka hata `failed` döner.
 */
export async function officePayments(client: { rpc: (...args: never[]) => unknown }, rows: OfficePayment[], orgId: string, limit: number): Promise<{ rows: OfficePayment[]; failed: boolean }> {
  const read = <R>(fn: string) => (client as unknown as { rpc: (fn: string, args: Record<string, string>) => OfficeQuery<R> }).rpc(fn, { p_org: orgId }).order('created_at', { ascending: false }).limit(limit);
  const merge = (own: OfficePayment[]) => {
    const ids = new Set(own.map((r) => r.id));
    const merged = [...rows.filter((r) => !parseExtensionType(r.extension_type) && !ids.has(r.id)), ...own];
    return merged.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, limit);
  };
  const own = await read<OfficePayment>('office_payments');
  if (own.error?.code !== 'PGRST202') return { rows: merge(own.data ?? []), failed: Boolean(own.error) };
  const { data, error } = await read<OfficeExtension>('extension_payments');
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
  return { rows: merge(extensions), failed: Boolean(error) && error?.code !== 'PGRST202' };
}
