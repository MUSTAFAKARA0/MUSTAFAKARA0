import type { OrgRole } from '@/platform/auth/permissions';
import type { AgentScope } from './constants';
import type { TaskStatus } from './tasks-schema';

/**
 * T-13 / T-14 · Görev işlemlerinin arayüz kararı (saf, istemci + sunucu ortak). Veritabanı kuralının BİREBİR aynası:
 * supabase/pending/20270308000001_task_scope.sql (crm_task_visible_for, tasks_read, crm_save_task, crm_set_task_status) ve
 * 20261209000001_customer_management.sql (crm_all_org_ids, crm_pool_org_ids), 20270215000001_assignment_scope.sql
 * (crm_manager_org_ids). Güvenlik kararı yine veritabanındadır; bu dosya yalnız hangi düğmenin görüneceğini belirler —
 * veritabanının reddedeceği bir işlem sunulmaz, izin verdiği bir işlem gizlenmez.
 */

/** İşlemi yapan kişi (oturum + ofis ayarı) */
export interface TaskActor {
  userId: string;
  role: OrgRole;
  /** crm_settings.agent_scope (satır yoksa 'own') */
  scope: AgentScope;
  /** Rol yetkileri (role_permissions) */
  leadsRead: boolean;
  leadsCreate: boolean;
  leadsUpdate: boolean;
  /** Görev paketi okunur kümede mi (crm_task_org_ids(false)) */
  packageReadable: boolean;
  /** Görev paketi yazılabilir ve abonelik yazmaya açık mı (crm_task_org_ids(true) + org_entitlement_core.can_write) */
  packageWritable: boolean;
  /** Veritabanı tekrarlayan görevi biliyor mu (tasks.repeat_rule); değilse düzenleyicide tekrar alanı gösterilmez */
  repeat?: boolean;
}

/** Görev kaydının karar için gereken alanları */
export interface TaskSubject {
  assignedTo: string | null;
  createdBy: string | null;
  status: TaskStatus | string;
  /**
   * Bağlı müşteri çağırana görünür mü (crm_customer_visible). Müşterisiz görevde true. Görev sorguları (tasks.ts, calendar.ts)
   * müşteri satırının RLS'ten gelip gelmediğine göre doldurur (taskCustomerState); verilmezse true sayılır.
   */
  customerVisible?: boolean;
  /**
   * Bağlı müşteri silinmiş ya da anonimleştirilmiş mi (customers.deleted_at / anonymized_at). crm_set_task_status böyle bir
   * görevin yeniden açılmasını reddeder (invalid_task); "Yeniden aç" sunulmaz. Verilmezse false sayılır.
   */
  customerClosed?: boolean;
}

/** Görev sorgusunun müşteri gömmesi (customer:customers(..., deleted_at, anonymized_at)); RLS gizlediyse null */
type CustomerEmbed = { deleted_at?: string | null; anonymized_at?: string | null };

/**
 * Görev satırından müşteri durumu (TaskSubject.customerVisible / customerClosed). Müşterisiz görev görünür ve etkindir;
 * bağ var ama müşteri satırı gelmediyse (RLS: crm_scope) görünmez; satır geldiyse silinmiş / anonimleştirilmiş mi bakılır.
 */
export function taskCustomerState(
  customerId: string | null,
  embed: CustomerEmbed | CustomerEmbed[] | null | undefined,
): { customerVisible: boolean; customerClosed: boolean } {
  if (customerId === null) return { customerVisible: true, customerClosed: false };
  const c = Array.isArray(embed) ? (embed[0] ?? null) : (embed ?? null);
  if (c === null) return { customerVisible: false, customerClosed: false };
  return { customerVisible: true, customerClosed: Boolean(c.deleted_at || c.anonymized_at) };
}

export interface TaskActions {
  /** Görevi görür (tasks_read) */
  view: boolean;
  /** İçeriği düzenler: başlık, not, tarih, hatırlatma, öncelik, bağlantı ekleme, zamanı değiştirme (crm_save_task) */
  edit: boolean;
  /** Tamamlar (crm_set_task_status → done) */
  complete: boolean;
  /** İptal eder (crm_set_task_status → cancelled) */
  cancel: boolean;
  /** Yeniden açar (crm_set_task_status → open; yazılabilir paket + abonelik + bağlı müşteri silinmemiş / anonimleştirilmemiş) */
  reopen: boolean;
  /** Sorumlusuz görevi KENDİNE alır (crm_save_task, assigned_to = kendisi) */
  claim: boolean;
  /** Sorumluyu serbestçe belirler: başkasına atar, devreder, sorumlusuz bırakır (yalnız sahip / yönetici) */
  reassign: boolean;
}

const NONE: TaskActions = { view: false, edit: false, complete: false, cancel: false, reopen: false, claim: false, reassign: false };

/** Sahip / yönetici mi (crm_manager_org_ids: role in ('owner', 'admin')) */
export const isTaskManager = (a: Pick<TaskActor, 'role'>): boolean => a.role === 'owner' || a.role === 'admin';

/** Ofisin bütün görevlerini görür mü (crm_all_org_ids: sahip / yönetici ya da agent_scope = 'all'; rol yetkisine bakmaz) */
export const seesAllTasks = (a: Pick<TaskActor, 'role' | 'scope'>): boolean => isTaskManager(a) || a.scope === 'all';

/** Ortak havuzu görür mü (crm_pool_org_ids: agent_scope = 'own_pool'; role bakmaz) */
export const seesTaskPool = (a: Pick<TaskActor, 'scope'>): boolean => a.scope === 'own_pool';

/**
 * Görünürlük kuralı (crm_task_visible_for): tümünü gören ya da [sorumlu / oluşturan ya da havuzdaki sorumlusuz görev] VE
 * bağlı müşteri görünür. Rol yetkisi ve paket ayrıca denetlenir (taskActions).
 */
export function taskVisibleFor(a: Pick<TaskActor, 'userId' | 'role' | 'scope'>, t: TaskSubject): boolean {
  if (seesAllTasks(a)) return true;
  const related = a.userId === t.assignedTo || a.userId === t.createdBy || (t.assignedTo === null && seesTaskPool(a));
  return related && t.customerVisible !== false;
}

/** Görev üzerinde hangi işlemler açık (veritabanının kabul edeceği küme) */
export function taskActions(a: TaskActor, t: TaskSubject): TaskActions {
  const visible = taskVisibleFor(a, t);
  // tasks_read: leads.read + okunur paket + görünürlük
  const view = a.leadsRead && a.packageReadable && visible;
  if (!view) return NONE;
  // crm_save_task (mevcut görev): leads.update + görünürlük + yazılabilir paket / abonelik + açık durum
  const edit = a.leadsUpdate && a.packageWritable && t.status === 'open';
  // crm_set_task_status: leads.update + okunur paket + görünürlük; kapatma kısıtlı abonelikte de açık
  const status = a.leadsUpdate;
  const manager = isTaskManager(a);
  return {
    view,
    edit,
    complete: status && t.status === 'open',
    cancel: status && t.status === 'open',
    // Yeniden açma yeni iştir: yazılabilir paket ve abonelik gerekir; silinmiş / anonimleştirilmiş müşterinin görevi açılmaz
    reopen: status && a.packageWritable && t.status !== 'open' && t.customerClosed !== true,
    // Danışman: yalnız sorumlusuz görevi kendine; sahip / yönetici zaten serbest (kendine alması da geçerli)
    claim: edit && t.assignedTo === null,
    reassign: edit && manager,
  };
}

/** Yeni görev açabilir mi (crm_save_task, p_id null): leads.create + yazılabilir paket / abonelik */
export const canCreateTask = (a: TaskActor): boolean => a.leadsCreate && a.packageWritable;

/** Yeni görevde sorumlu serbestçe seçilebilir mi (danışman yeni görevi yalnız kendine açar) */
export const canAssignNewTask = (a: TaskActor): boolean => canCreateTask(a) && isTaskManager(a);

/**
 * Düzenleyicideki "Sorumlu" alanı (T-14). Metin yalnız çağıran ve form için DOĞRU olduğunda gösterilir:
 *   select → sahip / yönetici: herkes + "Atanmamış"
 *   claim  → danışman, sorumlusuz görev: "Atanmamış" ya da "Ben (üstlen)"
 *   fixed  → değiştirilemez; metin gerçek durumu söyler (yeni görevde "Görev size atanır", başkasının görevinde onun adı)
 */
export type AssigneeField = { kind: 'select' } | { kind: 'claim' } | { kind: 'fixed'; text: string; hint?: string };

export function assigneeField(a: TaskActor, task: (TaskSubject & { assigneeName?: string | null }) | null): AssigneeField {
  if (task === null) {
    if (canAssignNewTask(a)) return { kind: 'select' };
    // Danışmanın yeni görevi her zaman kendisine açılır
    return { kind: 'fixed', text: 'Görev size atanır' };
  }
  const act = taskActions(a, task);
  if (act.reassign) return { kind: 'select' };
  if (act.claim) return { kind: 'claim' };
  const hint = isTaskManager(a) ? undefined : 'Sorumluyu yalnız ofis sahibi ya da yöneticisi değiştirebilir.';
  if (task.assignedTo === null) return { kind: 'fixed', text: 'Atanmamış (ortak)', hint };
  if (task.assignedTo === a.userId) return { kind: 'fixed', text: 'Siz', hint };
  return { kind: 'fixed', text: task.assigneeName ?? 'Başka bir üye', hint };
}

/**
 * Düzenleyicinin gönderdiği sorumlu değeri: sunucuya yalnız veritabanının kabul edeceği değişiklik gider.
 * undefined → alan gönderilmez (sorumlu değişmez; yeni görevde veritabanı oluşturanı atar).
 */
export function assigneeToSend(field: AssigneeField, task: TaskSubject | null, chosen: string | null | undefined, userId: string): string | null | undefined {
  if (field.kind === 'select') return chosen ?? null;
  if (field.kind === 'claim' && task?.assignedTo === null && chosen === userId) return userId;
  return undefined;
}
