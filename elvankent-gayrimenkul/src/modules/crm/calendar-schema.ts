import { etiketHaritasi } from '@/i18n/cekirdek';
import { TAKVIM } from '@/i18n/tr/panel/takvim';
import { addDays, dayStartIso, localDate } from '@/modules/crm/tasks-schema';

/**
 * P2-C2 · Takvim: saf yardımcılar (sunucu ve istemci). Bütün gün hesapları Europe/Istanbul (sabit +03:00, yaz saati yok).
 * Tarihler YYYY-MM-DD yerel gün; aralıklar [başlangıç, bitiş) UTC ISO olarak sorgulanır.
 */
export const CALENDAR_VIEWS = ['gun', 'hafta', 'ay', 'liste'] as const;
export type CalendarView = (typeof CALENDAR_VIEWS)[number];
export const CALENDAR_VIEW_LABELS: Record<CalendarView, string> = /* @__PURE__ */ etiketHaritasi(TAKVIM, 'gorunum');

export const CALENDAR_KINDS = ['hepsi', 'randevu', 'gorev'] as const;
export type CalendarKind = (typeof CALENDAR_KINDS)[number];
export const CALENDAR_STATES = ['aktif', 'tamamlanan', 'iptal', 'hepsi'] as const;
export type CalendarState = (typeof CALENDAR_STATES)[number];

const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Geçerli takvim günü mü (31 Şubat gibi taşan tarihler reddedilir); 2000–2099 */
export function isLocalDay(v: unknown): v is string {
  if (typeof v !== 'string' || !DATE_RE.test(v)) return false;
  const d = new Date(`${v}T12:00:00Z`);
  const y = d.getUTCFullYear();
  return d.toISOString().slice(0, 10) === v && y >= 2000 && y <= 2099;
}

const pick = <T extends readonly string[]>(list: T, v: unknown, fallback: T[number]): T[number] =>
  typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T[number]) : fallback;

export interface CalendarParams {
  view: CalendarView;
  day: string;
  kind: CalendarKind;
  state: CalendarState;
  /** 'ben' | üye kimliği | undefined (herkes) */
  assignee?: string;
}

export function parseCalendarParams(sp: Record<string, string | string[] | undefined>, now: Date = new Date()): CalendarParams {
  const first = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : sp[k]) as string | undefined;
  const raw = first('danisman');
  return {
    view: pick(CALENDAR_VIEWS, first('gorunum'), 'hafta'),
    day: isLocalDay(first('tarih')) ? first('tarih')! : localDate(now),
    kind: pick(CALENDAR_KINDS, first('tur'), 'hepsi'),
    state: pick(CALENDAR_STATES, first('durum'), 'aktif'),
    assignee: raw === 'ben' || (raw && UUID_RE.test(raw)) ? raw : undefined,
  };
}

/** Haftanın günü (Pazartesi = 0) */
export function weekdayIndex(day: string): number {
  return (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
}
export const startOfWeek = (day: string) => addDays(day, -weekdayIndex(day));
export const startOfMonth = (day: string) => `${day.slice(0, 8)}01`;
export function addMonths(day: string, n: number): string {
  const [y, m] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1, 12));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0, 12)).getUTCDate();
  const d = Math.min(Number(day.slice(8, 10)), last);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export interface CalendarRange {
  /** Gösterilen ilk ve son+1 yerel gün */
  from: string;
  to: string;
  days: string[];
  /** Sorgu sınırları (UTC ISO) */
  startIso: string;
  endIso: string;
  prev: string;
  next: string;
}

/** Görünüm aralığı. Ay: ayın ilk gününün haftasından son gününün haftasının sonuna (tam haftalar). Liste: 14 gün. */
export function calendarRange(view: CalendarView, day: string): CalendarRange {
  let from: string;
  let to: string;
  let prev: string;
  let next: string;
  if (view === 'gun') {
    from = day;
    to = addDays(day, 1);
    prev = addDays(day, -1);
    next = addDays(day, 1);
  } else if (view === 'hafta') {
    from = startOfWeek(day);
    to = addDays(from, 7);
    prev = addDays(day, -7);
    next = addDays(day, 7);
  } else if (view === 'ay') {
    const first = startOfMonth(day);
    const lastDay = addDays(startOfMonth(addMonths(first, 1)), -1);
    from = startOfWeek(first);
    to = addDays(startOfWeek(lastDay), 7);
    prev = addMonths(day, -1);
    next = addMonths(day, 1);
  } else {
    from = day;
    to = addDays(day, 14);
    prev = addDays(day, -14);
    next = addDays(day, 14);
  }
  const days: string[] = [];
  for (let d = from; d < to; d = addDays(d, 1)) days.push(d);
  return { from, to, days, startIso: dayStartIso(from), endIso: dayStartIso(to), prev, next };
}

export interface CalendarEvent {
  kind: 'appointment' | 'task';
  id: string;
  /** Başlangıç (UTC ISO). Tüm gün görevde günün yerel başlangıcı. */
  start: string;
  end: string;
  allDay: boolean;
  title: string;
  status: string;
  /** Görüntü durumu */
  state: 'overdue' | 'upcoming' | 'done' | 'cancelled';
  assignedTo: string | null;
  assigneeName: string | null;
  /** Görev: oluşturan (işlem kararı için; randevuda null) */
  createdBy: string | null;
  customerId: string | null;
  customerName: string | null;
  /** Görev: bağlı müşteri görünür mü (task-actions.ts taskCustomerState; randevuda verilmez) */
  customerVisible?: boolean;
  /** Görev: bağlı müşteri silinmiş / anonimleştirilmiş mi (yeniden açılamaz; randevuda verilmez) */
  customerClosed?: boolean;
  leadId: string | null;
  propertyId: string | null;
  propertyLabel: string | null;
  /** Görev: sürüm; randevu: updated_at (eşzamanlı değişiklik denetimi) */
  version: number | null;
  updatedAt: string;
  durationMinutes: number | null;
  priority: string | null;
  conflict: boolean;
}

/** Aynı danışmanın zamanı çakışan etkin randevuları (yalnız bilgilendirme; kayıt engellenmez) */
export function markConflicts(events: CalendarEvent[]): CalendarEvent[] {
  const active = events.filter((e) => e.kind === 'appointment' && e.assignedTo && (e.state === 'upcoming' || e.state === 'overdue'));
  const hit = new Set<string>();
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i];
      const b = active[j];
      if (a.assignedTo === b.assignedTo && Date.parse(a.start) < Date.parse(b.end) && Date.parse(b.start) < Date.parse(a.end)) {
        hit.add(a.id);
        hit.add(b.id);
      }
    }
  }
  return events.map((e) => (hit.has(e.id) ? { ...e, conflict: true } : e));
}

/** Etkinliğin düştüğü yerel gün(ler) — çok günlü randevu yok (en çok 8 saat); başlangıç günü esas */
export const eventDay = (e: Pick<CalendarEvent, 'start'>) => localDate(e.start);

export function groupByDay(events: CalendarEvent[]): Map<string, CalendarEvent[]> {
  const m = new Map<string, CalendarEvent[]>();
  for (const e of [...events].sort((a, b) => (a.allDay === b.allDay ? Date.parse(a.start) - Date.parse(b.start) : a.allDay ? -1 : 1))) {
    const k = eventDay(e);
    const list = m.get(k);
    if (list) list.push(e);
    else m.set(k, [e]);
  }
  return m;
}
