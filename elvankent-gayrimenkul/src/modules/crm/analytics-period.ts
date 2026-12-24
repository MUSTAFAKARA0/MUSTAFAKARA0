/**
 * P2-E · Analitik — saf yardımcılar (istemci ve birim testinde de kullanılır): tipler, dönem çözümü, oran ve süre metni.
 */
import { trCevirici, type Locale, type T } from '@/i18n/cekirdek';
import { ANALITIK } from '@/i18n/tr/panel/analitik';
import { formatDecimal, formatPercent } from '@/lib/format';

/* İleti ve süre metni üreten işlevler `t` alır (varsayılan Türkçe) */
type AnalitikT = T<typeof ANALITIK.tr>;
const TR = trCevirici(ANALITIK);

export const PERIOD_PRESETS = [7, 30, 90, 365] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];
export const MAX_RANGE_DAYS = 366;
export const MIN_SAMPLE = 5;

export interface Ratio {
  num: number;
  den: number;
  /** Payda 5'in altındaysa NULL (yetersiz veri) */
  rate: number | null;
}
export interface Stat {
  n: number;
  median: number | null;
  p90: number | null;
}

export interface SalesAnalytics {
  as_of: string;
  window: { from: string; to: string; start: string; end: string };
  scope: 'office' | 'mine';
  data_since: { activity_integrity: string | null; pipeline_events: string | null };
  cohort: {
    leads: number;
    customers: number;
    unanswered_open: number;
    closed_without_contact: number;
    response_hours: Stat;
    response_unverified: number;
    response_buckets: { lt1h: number; h1_4: number; h4_24: number; gt24h: number; none: number };
    contacted: Ratio;
    appointment: Ratio;
    appointment_completed: Ratio;
    won_to_date: Ratio;
  };
  sources: { source: string; leads: number; appointment: Ratio; won: Ratio }[];
  funnel: {
    stages: { id: string; name: string; system_key: string | null; reached: number; skipped: number; from_previous: Ratio | null }[];
    won: number;
    lost: number;
    open: number;
  };
  closing: { won: number; lost: number; win_rate: Ratio; days_to_win: Stat; lost_reasons: { reason: string; count: number }[] };
  tasks: { due: number; on_time: number; late: number; overdue_open: number; not_yet_due: number; cancelled: number; on_time_rate: Ratio } | null;
}

export interface AgentRow {
  user_id: string | null;
  active: boolean;
  leads: number;
  unanswered_open: number;
  appointment: Ratio;
  won_current: number;
  lost_current: number;
  won_at_close: number | null;
  first_contacts: number | null;
  response_hours: Stat | null;
  tasks: { on_time: Ratio; overdue_open: number } | null;
}
export interface TeamAnalytics {
  as_of: string;
  window: SalesAnalytics['window'];
  data_since: { activity_integrity: string | null };
  rows: AgentRow[];
}

export interface Period {
  from: string;
  to: string;
  preset: PeriodPreset | null;
  days: number;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ist = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(d);
const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000) + 1;

/** Arama parametrelerinden dönem: ?donem=7|30|90|365 ya da ?bas=YYYY-AA-GG&bit=YYYY-AA-GG (en çok 366 gün, bugünü geçemez) */
export function resolvePeriod(sp: { donem?: string; bas?: string; bit?: string }, asOf: Date, t: AnalitikT = TR): { period: Period; error: string | null } {
  const today = ist(asOf);
  const preset = (n: PeriodPreset): Period => ({ from: addDays(today, -(n - 1)), to: today, preset: n, days: n });
  if (sp.bas || sp.bit) {
    const from = sp.bas && DAY.test(sp.bas) && !Number.isNaN(Date.parse(sp.bas)) ? sp.bas : null;
    const to = sp.bit && DAY.test(sp.bit) && !Number.isNaN(Date.parse(sp.bit)) ? sp.bit : null;
    if (!from || !to) return { period: preset(30), error: t('hata.aralikGecersiz') };
    const end = to > today ? today : to;
    if (from > end) return { period: preset(30), error: t('hata.aralikTers') };
    const days = daysBetween(from, end);
    if (days > MAX_RANGE_DAYS) return { period: preset(30), error: t('hata.aralikUzun') };
    return { period: { from, to: end, preset: null, days }, error: null };
  }
  const n = Number(sp.donem);
  return { period: preset((PERIOD_PRESETS as readonly number[]).includes(n) ? (n as PeriodPreset) : 30), error: null };
}

/** Oran metni: payda < 5 → NULL (yetersiz veri); aksi halde "%55,6" */
export const pct = (r: Ratio | null | undefined, locale: Locale = 'tr') =>
  !r || r.rate === null
    ? null
    : formatPercent(r.rate * 100, { maximumFractionDigits: 1, minimumFractionDigits: r.rate > 0 && r.rate * 100 < 10 ? 1 : 0 }, locale);

/** Saat → okunur süre ("45 dk", "3,5 sa", "2,1 gün") */
export function duration(hours: number | null | undefined, t: AnalitikT = TR) {
  if (hours === null || hours === undefined) return null;
  if (hours < 1) return t('sure.dakika', { sayi: Math.max(1, Math.round(hours * 60)) });
  if (hours < 48) return t('sure.saat', { sayi: formatDecimal(hours, undefined, t.locale) });
  return t('sure.gun', { sayi: formatDecimal(hours / 24, undefined, t.locale) });
}
