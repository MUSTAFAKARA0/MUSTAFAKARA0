import { z } from 'zod';
import { etiketHaritasi, trCevirici, type T } from '@/i18n/cekirdek';
import { GOREV } from '@/i18n/tr/panel/gorev';
import { formatDayMonth } from '@/lib/format';

/* İleti ve metin üreten her şey `t` alır (varsayılan Türkçe); etiketin başka dili: etiketHaritasi(GOREV, 'oncelik', t) */
type GorevT = T<typeof GOREV.tr>;
const TR = /* @__PURE__ */ trCevirici(GOREV);

/**
 * P2-C1 · Görev girişi ve gün hesapları (istemci + sunucu ortak). Saat dilimi her zaman Europe/Istanbul: "bugün", "gecikmiş" ve
 * tüm gün görevlerinin günü veritabanındaki crm_local_date() ile aynı kuralla hesaplanır. Türkiye 2016'dan beri sabit UTC+03:00.
 */
export const TASK_TZ = 'Europe/Istanbul';
export const TASK_TZ_OFFSET = '+03:00';

export const TASK_PRIORITIES = ['high', 'normal', 'low'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export const TASK_STATUSES = ['open', 'done', 'cancelled'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = /* @__PURE__ */ etiketHaritasi(GOREV, 'oncelik');
export const TASK_STATUS_LABELS: Record<TaskStatus, string> = /* @__PURE__ */ etiketHaritasi(GOREV, 'durum');
export const TASK_STATUS_TONES: Record<TaskStatus, 'info' | 'success' | 'neutral'> = { open: 'info', done: 'success', cancelled: 'neutral' };

/** Hatırlatma seçenekleri: son tarihe göre dakika cinsinden (null: hatırlatma yok). Adları: GOREV 'hatirlatma.<değer>' */
export const REMINDER_OPTIONS = [
  { value: 'none', minutes: null },
  { value: '0', minutes: 0 },
  { value: '30', minutes: 30 },
  { value: '60', minutes: 60 },
  { value: '1440', minutes: 1440 },
] as const;
export type ReminderOption = (typeof REMINDER_OPTIONS)[number]['value'];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function realDate(v: string): boolean {
  const t = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === v;
}

export const makeTaskInputSchema = (t: GorevT = TR) => z
  .object({
    title: z.string().trim().min(1, { error: t('hata.baslikYok') }).max(120, { error: t('hata.baslikUzun') }),
    notes: z.string().trim().max(2000, { error: t('hata.notUzun') }).optional().default(''),
    dueDate: z
      .string()
      .refine((v) => v === '' || (DATE_RE.test(v) && realDate(v)), { error: t('hata.tarih') })
      .default(''),
    dueTime: z
      .string()
      .refine((v) => v === '' || TIME_RE.test(v), { error: t('hata.saat') })
      .default(''),
    reminder: z.enum(REMINDER_OPTIONS.map((r) => r.value) as [ReminderOption, ...ReminderOption[]]).default('none'),
    priority: z.enum(TASK_PRIORITIES, { error: t('hata.oncelik') }).default('normal'),
    assignedTo: z.uuid({ error: t('hata.sorumlu') }).nullable().optional(),
    customerId: z.uuid().nullable().optional(),
    leadId: z.uuid().nullable().optional(),
    propertyId: z.uuid().nullable().optional(),
    appointmentId: z.uuid().nullable().optional(),
  })
  .superRefine((d, ctx) => {
    if (d.dueTime && !d.dueDate) ctx.addIssue({ code: 'custom', path: ['dueDate'], message: t('hata.saatTarihsiz') });
    if (d.reminder !== 'none' && !d.dueDate) ctx.addIssue({ code: 'custom', path: ['reminder'], message: t('hata.hatirlatmaTarihsiz') });
  });
export const taskInputSchema = makeTaskInputSchema();
export type TaskInput = z.input<typeof taskInputSchema>;
export type TaskData = z.output<typeof taskInputSchema>;

/** Yerel (İstanbul) tarih + saat → ISO. Saat yoksa tüm gün (gün başı). */
export function toDueIso(date: string, time: string): { dueAt: string | null; allDay: boolean } {
  if (!date) return { dueAt: null, allDay: false };
  if (!time) return { dueAt: `${date}T00:00:00${TASK_TZ_OFFSET}`, allDay: true };
  return { dueAt: `${date}T${time}:00${TASK_TZ_OFFSET}`, allDay: false };
}

/** Hatırlatma zamanı: tüm gün görevde son gün sabah 09:00 (yerel) temel alınır */
export function toRemindIso(date: string, time: string, reminder: ReminderOption): string | null {
  const opt = REMINDER_OPTIONS.find((r) => r.value === reminder);
  if (!date || !opt || opt.minutes === null) return null;
  const base = new Date(`${date}T${time || '09:00'}:00${TASK_TZ_OFFSET}`).getTime();
  return new Date(base - opt.minutes * 60_000).toISOString();
}

const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: TASK_TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const hm = new Intl.DateTimeFormat('en-GB', { timeZone: TASK_TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** İstanbul takvim günü (YYYY-MM-DD) — veritabanındaki crm_local_date() ile aynı */
export function localDate(value: string | Date): string {
  return ymd.format(new Date(value));
}
export function localTime(value: string | Date): string {
  return hm.format(new Date(value));
}
/** Yerel gün + n gün (YYYY-MM-DD) */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** Yerel günün UTC başlangıcı (İstanbul 00:00) */
export function dayStartIso(day: string): string {
  return new Date(`${day}T00:00:00${TASK_TZ_OFFSET}`).toISOString();
}

export type DueState = 'overdue' | 'today' | 'upcoming' | 'none';

/** Son tarih durumu (yalnız açık görev için anlamlı) */
export function dueState(task: { dueAt: string | null; allDay: boolean; status: TaskStatus }, now: Date = new Date()): DueState {
  if (!task.dueAt || task.status !== 'open') return 'none';
  const today = localDate(now);
  const day = localDate(task.dueAt);
  if (task.allDay) return day < today ? 'overdue' : day === today ? 'today' : 'upcoming';
  if (new Date(task.dueAt).getTime() < now.getTime()) return 'overdue';
  return day === today ? 'today' : 'upcoming';
}

/** "Bugün 14:30", "Yarın", "Dün 09:00", "12 Ara" (+ saat) */
export function formatDue(task: { dueAt: string | null; allDay: boolean }, now: Date = new Date(), t: GorevT = TR): string | null {
  if (!task.dueAt) return null;
  const today = localDate(now);
  const day = localDate(task.dueAt);
  const saat = task.allDay ? null : localTime(task.dueAt);
  if (day === today) return saat ? t('son.bugunSaat', { saat }) : t('son.bugun');
  if (day === addDays(today, 1)) return saat ? t('son.yarinSaat', { saat }) : t('son.yarin');
  if (day === addDays(today, -1)) return saat ? t('son.dunSaat', { saat }) : t('son.dun');
  const tarih = formatDayMonth(task.dueAt, t.locale);
  return saat ? t('son.tarihSaat', { tarih, saat }) : tarih;
}

/** Kaydedilmiş görevden düzenleyici girişine (yerel tarih ve saat; hatırlatma en yakın seçenek) */
export function toTaskInput(t: {
  title: string;
  notes: string | null;
  dueAt: string | null;
  allDay: boolean;
  remindAt: string | null;
  priority: TaskPriority;
  assignedTo: string | null;
  customerId: string | null;
  leadId: string | null;
  propertyId: string | null;
  appointmentId: string | null;
}): TaskInput {
  let reminder: ReminderOption = 'none';
  if (t.dueAt && t.remindAt) {
    const base = t.allDay ? new Date(`${localDate(t.dueAt)}T09:00:00${TASK_TZ_OFFSET}`).getTime() : new Date(t.dueAt).getTime();
    const diff = Math.round((base - new Date(t.remindAt).getTime()) / 60_000);
    reminder = (REMINDER_OPTIONS.find((r) => r.minutes === diff)?.value ?? '0') as ReminderOption;
  }
  return {
    title: t.title,
    notes: t.notes ?? '',
    dueDate: t.dueAt ? localDate(t.dueAt) : '',
    dueTime: t.dueAt && !t.allDay ? localTime(t.dueAt) : '',
    reminder,
    priority: t.priority,
    assignedTo: t.assignedTo,
    customerId: t.customerId,
    leadId: t.leadId,
    propertyId: t.propertyId,
    appointmentId: t.appointmentId,
  };
}

/** Sunucu / şema hata anahtarlarının okunur adları */
export const TASK_FIELD_LABELS: Record<string, string> = /* @__PURE__ */ etiketHaritasi(GOREV, 'alan');
