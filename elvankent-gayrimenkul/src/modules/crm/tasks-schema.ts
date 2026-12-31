import { z } from 'zod';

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

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = { high: 'Yüksek', normal: 'Normal', low: 'Düşük' };
export const TASK_STATUS_LABELS: Record<TaskStatus, string> = { open: 'Açık', done: 'Tamamlandı', cancelled: 'İptal' };
export const TASK_STATUS_TONES: Record<TaskStatus, 'info' | 'success' | 'neutral'> = { open: 'info', done: 'success', cancelled: 'neutral' };

/** Hatırlatma seçenekleri: son tarihe göre dakika cinsinden (null: hatırlatma yok) */
export const REMINDER_OPTIONS = [
  { value: 'none', label: 'Hatırlatma yok', minutes: null },
  { value: '0', label: 'Son tarihte', minutes: 0 },
  { value: '30', label: '30 dakika önce', minutes: 30 },
  { value: '60', label: '1 saat önce', minutes: 60 },
  { value: '1440', label: '1 gün önce', minutes: 1440 },
] as const;
export type ReminderOption = (typeof REMINDER_OPTIONS)[number]['value'];

/** Tekrar: görev tamamlanınca sıradaki görev açılır (crm_set_task_status). 'none' yalnız formdadır; veritabanında boş değerdir. */
export const TASK_REPEATS = ['daily', 'weekly', 'monthly'] as const;
export type TaskRepeat = (typeof TASK_REPEATS)[number];
export type RepeatOption = 'none' | TaskRepeat;
export const TASK_REPEAT_LABELS: Record<RepeatOption, string> = { none: 'Tekrar yok', daily: 'Her gün', weekly: 'Her hafta', monthly: 'Her ay' };

/** Tekrar bitişinin üst sınırı (crm_save_task ile aynı) */
const REPEAT_UNTIL_MAX = '2100-12-31';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function realDate(v: string): boolean {
  const t = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === v;
}

export const taskInputSchema = z
  .object({
    title: z.string().trim().min(1, { error: 'Görev başlığı yazın.' }).max(120, { error: 'Başlık en fazla 120 karakter olabilir.' }),
    notes: z.string().trim().max(2000, { error: 'Not en fazla 2000 karakter olabilir.' }).optional().default(''),
    dueDate: z
      .string()
      .refine((v) => v === '' || (DATE_RE.test(v) && realDate(v)), { error: 'Geçerli bir tarih seçin.' })
      .default(''),
    dueTime: z
      .string()
      .refine((v) => v === '' || TIME_RE.test(v), { error: 'Geçerli bir saat seçin.' })
      .default(''),
    reminder: z.enum(REMINDER_OPTIONS.map((r) => r.value) as [ReminderOption, ...ReminderOption[]]).default('none'),
    priority: z.enum(TASK_PRIORITIES, { error: 'Öncelik seçin.' }).default('normal'),
    /** Yalnız tekrar sütunları varken gönderilir; gönderilmezse görevin tekrarı değişmez */
    repeat: z.enum(['none', ...TASK_REPEATS], { error: 'Tekrar seçin.' }).optional(),
    repeatUntil: z
      .string()
      .refine((v) => v === '' || (DATE_RE.test(v) && realDate(v) && v <= REPEAT_UNTIL_MAX), { error: 'Geçerli bir tarih seçin.' })
      .optional(),
    assignedTo: z.uuid({ error: 'Sorumlu seçin.' }).nullable().optional(),
    customerId: z.uuid().nullable().optional(),
    leadId: z.uuid().nullable().optional(),
    propertyId: z.uuid().nullable().optional(),
    appointmentId: z.uuid().nullable().optional(),
  })
  .superRefine((d, ctx) => {
    if (d.dueTime && !d.dueDate) ctx.addIssue({ code: 'custom', path: ['dueDate'], message: 'Saat için tarih de seçin.' });
    if (d.reminder !== 'none' && !d.dueDate) ctx.addIssue({ code: 'custom', path: ['reminder'], message: 'Hatırlatma için son tarih seçin.' });
    if (d.repeat && d.repeat !== 'none') {
      if (!d.dueDate) ctx.addIssue({ code: 'custom', path: ['repeat'], message: 'Tekrar için son tarih seçin.' });
      else if (d.repeatUntil && d.repeatUntil < d.dueDate) {
        ctx.addIssue({ code: 'custom', path: ['repeatUntil'], message: 'Bitiş, son tarihten önce olamaz.' });
      }
    }
  });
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

const dayLabel = new Intl.DateTimeFormat('tr-TR', { timeZone: TASK_TZ, day: 'numeric', month: 'short' });

/** "Bugün 14:30", "Yarın", "Dün 09:00", "12 Ara" (+ saat) */
export function formatDue(task: { dueAt: string | null; allDay: boolean }, now: Date = new Date()): string | null {
  if (!task.dueAt) return null;
  const today = localDate(now);
  const day = localDate(task.dueAt);
  const time = task.allDay ? '' : ` ${localTime(task.dueAt)}`;
  if (day === today) return `Bugün${time}`;
  if (day === addDays(today, 1)) return `Yarın${time}`;
  if (day === addDays(today, -1)) return `Dün${time}`;
  return `${dayLabel.format(new Date(task.dueAt))}${time}`;
}

/** Görev durumu değişince tekrarın sonucu (crm_set_task_status › repeat) */
export interface RepeatResult {
  state: 'opened' | 'ended' | 'restricted' | 'customer' | 'kept' | 'resumed' | 'stopped' | 'undone';
  dueAt?: string;
  allDay?: boolean;
}

/** Tekrarın sonucu kullanıcıya nasıl anlatılır; söylenecek bir şey yoksa undefined */
export function repeatNote(r: RepeatResult | null | undefined, now: Date = new Date()): string | undefined {
  if (!r) return undefined;
  if (r.state === 'opened') {
    const due = formatDue({ dueAt: r.dueAt ?? null, allDay: r.allDay ?? false }, now);
    return `Sıradaki görev açıldı${due ? `: ${due}` : ''}.`;
  }
  if (r.state === 'ended') return 'Tekrarın sonuna gelindi; yeni görev açılmadı.';
  if (r.state === 'restricted') return 'Paketiniz yeni göreve kapalı olduğu için sıradaki görev açılmadı.';
  if (r.state === 'customer') return 'Müşteri silindiği için sıradaki görev açılmadı.';
  if (r.state === 'kept') return 'Tekrar sonraki görevde sürüyor; bu görev artık tekrarlanmaz.';
  if (r.state === 'resumed') return 'Sıradaki görev iptal edildiği için tekrar bu görevde sürer.';
  if (r.state === 'stopped') return 'Tekrar sonraki görevde durmuş; bu görev de tekrarlanmaz. Sürsün isterseniz Düzenle ile tekrar seçin.';
  return undefined;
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
  repeat?: TaskRepeat | null;
  repeatUntil?: string | null;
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
    repeat: t.repeat ?? 'none',
    repeatUntil: t.repeatUntil ?? '',
  };
}

/** Sunucu / şema hata anahtarlarının okunur adları */
export const TASK_FIELD_LABELS: Record<string, string> = {
  title: 'Başlık',
  notes: 'Not',
  dueDate: 'Son tarih',
  dueTime: 'Saat',
  reminder: 'Hatırlatma',
  priority: 'Öncelik',
  assignedTo: 'Sorumlu',
  repeat: 'Tekrar',
  repeatUntil: 'Tekrar bitişi',
};
