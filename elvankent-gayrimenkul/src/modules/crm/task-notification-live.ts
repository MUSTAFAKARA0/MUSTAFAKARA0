/**
 * KT-12 · Zamanlı görev bildirimlerinin (task_overdue / task_due) "hâlâ geçerli mi" kuralı. Saf modül: zil listesi, zil rozeti
 * (okunmamış sayısı), birim ve güvenlik testleri aynı kuralı paylaşır.
 *
 * Sorun: crm_sync_my_notifications bu satırları bir kez yazar (dedupe_key ile tekil) ve görev sonradan tamamlanınca, iptal
 * edilince, başkasına atanınca ya da son tarihi değişince satırı geri almaz. "Bugün" ekranı ise gecikmiş görevleri her seferinde
 * güncel görevlerden hesaplar (listTasks + dueState). Zil bu yüzden "Geciken görev" gösterirken Bugün 0 diyebiliyordu.
 *
 * Kural (Bugün ekranıyla aynı): bildirim yalnız görev çağıranın oturumuyla (RLS) okunabiliyorsa, hâlâ açıksa, hâlâ çağırana
 * atanmışsa ve dueState hâlâ bildirim türüne uyuyorsa (task_overdue → 'overdue', task_due → 'today') görünür. Ayrıca bildirimin
 * damgası görevin güncel durumuna uymalıdır: gecikmede son tarih (epoch saniye; SQL: extract(epoch from due_at)::bigint),
 * bugünde yerel gün (SQL: crm_local_date(now())). Böylece son tarihi değişen görevin eski satırı gizlenir, yenisi görünür.
 * Diğer bildirim türleri (task_reminder, task_assigned, lead_assigned, …) bu kuraldan ETKİLENMEZ.
 *
 * Bildirim satırı silinmez ve okundu bilgisi değişmez: yalnız okurken süzülür (migration gerekmez).
 */
import { dueState, localDate } from './tasks-schema';

export const TIMED_TASK_KINDS = ['task_overdue', 'task_due'] as const;
export type TimedTaskKind = (typeof TIMED_TASK_KINDS)[number];

export function isTimedTaskKind(kind: string): kind is TimedTaskKind {
  return (TIMED_TASK_KINDS as readonly string[]).includes(kind);
}

/** Görevin güncel hâli (çağıranın oturumuyla okunmuş satır) */
export interface LiveTaskRow {
  id: string;
  status: string;
  assigned_to: string | null;
  due_at: string | null;
  all_day: boolean;
}

export interface TimedNotificationRow {
  kind: string;
  entity_id: string;
  dedupe_key?: string | null;
}

/** dedupe_key = "<tür>:<görev kimliği>:<damga>" → damga; biçim uymuyorsa null (yalnız güncel durum denetlenir) */
export function notificationStamp(row: TimedNotificationRow): string | null {
  const prefix = `${row.kind}:${row.entity_id}:`;
  if (!row.dedupe_key || !row.dedupe_key.startsWith(prefix)) return null;
  const stamp = row.dedupe_key.slice(prefix.length);
  return stamp === '' ? null : stamp;
}

/** SQL ile aynı damga: extract(epoch from due_at)::bigint (yuvarlanır) */
export function dueEpochStamp(dueAt: string): string | null {
  const ms = Date.parse(dueAt);
  return Number.isNaN(ms) ? null : String(Math.round(ms / 1000));
}

/**
 * Bildirim zilde görünmeli mi. Zamanlı olmayan türler için her zaman true (davranış değişmez).
 * task: aynı kimlikli görevin çağıranın oturumuyla okunan hâli; okunamıyorsa (RLS, silinmiş, sorgu hatası) undefined → gizlenir.
 */
export function isTaskNotificationLive(row: TimedNotificationRow, task: LiveTaskRow | undefined, userId: string, now: Date = new Date()): boolean {
  if (!isTimedTaskKind(row.kind)) return true;
  if (!task || task.id !== row.entity_id) return false;
  if (task.status !== 'open' || task.assigned_to !== userId || !task.due_at) return false;
  const state = dueState({ dueAt: task.due_at, allDay: Boolean(task.all_day), status: 'open' }, now);
  const stamp = notificationStamp(row);
  if (row.kind === 'task_overdue') return state === 'overdue' && (stamp === null || stamp === dueEpochStamp(task.due_at));
  return state === 'today' && (stamp === null || stamp === localDate(now));
}
