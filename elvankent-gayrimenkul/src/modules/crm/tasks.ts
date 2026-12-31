import 'server-only';
import { z } from 'zod';
import { isUuid, one } from '@/lib/utils';
import { turkishPattern } from '@/lib/turkish-search';
import { readOrThrow } from '@/lib/supabase/read';
import { assertNoDbError, NotFoundError } from '@/platform/actions';
import type { OrgContext } from '@/platform/auth/session';
import { getCrmMode } from './customers';
import { getMembers, type Member } from './admin-queries';
import { addDays, dayStartIso, localDate, type TaskPriority, type TaskRepeat, type TaskStatus } from './tasks-schema';
import { taskCustomerState, type TaskActor } from './task-actions';
import type { AgentScope } from './constants';

/**
 * P2-C1 · Görev okuma. Görünürlük ve paket veritabanında (RLS: okunur paket kümesi + P2-A görünürlüğü) uygulanır; buradaki
 * sorgular yalnız çağıranın oturumuyla çalışır. CT uygulanmamışsa (eski şema) `available: false` döner, ekranlar bölümü gizler.
 */
const LEGACY = new Set(['42P01', 'PGRST205', 'PGRST204', '42703', 'PGRST200']);
const isLegacy = (e: { code?: string } | null | undefined) => Boolean(e && LEGACY.has(e.code ?? ''));

type Rel<T> = T | T[] | null;

export interface TaskView {
  id: string;
  title: string;
  notes: string | null;
  dueAt: string | null;
  allDay: boolean;
  remindAt: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  assignedTo: string | null;
  assigneeName: string | null;
  createdBy: string | null;
  customerId: string | null;
  customerName: string | null;
  /** Bağlı müşteri çağırana görünür mü (müşterisiz görevde true) — task-actions.ts taskCustomerState */
  customerVisible: boolean;
  /** Bağlı müşteri silinmiş / anonimleştirilmiş mi: görev yeniden açılamaz */
  customerClosed: boolean;
  leadId: string | null;
  propertyId: string | null;
  propertyLabel: string | null;
  appointmentId: string | null;
  completedAt: string | null;
  /** Tekrar (tek seferlik görevde null) ve son günü (YYYY-MM-DD) */
  repeat: TaskRepeat | null;
  repeatUntil: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface TaskEventView {
  id: number;
  version: number;
  action: string;
  changes: Record<string, unknown>;
  changedBy: string | null;
  changedByName: string | null;
  createdAt: string;
}

const SELECT =
  'id, title, notes, due_at, all_day, remind_at, priority, status, assigned_to, created_by, customer_id, lead_id, property_id, appointment_id, completed_at, version, created_at, updated_at, customer:customers(id, full_name, deleted_at, anonymized_at), property:properties(id, reference_no, title)';
/** Tekrar sütunları (bekleyen geçiş: task_repeat); yoksa liste onlarsız okunur */
const REPEAT_SELECT = `${SELECT}, repeat_rule, repeat_until`;

type Row = {
  id: string;
  title: string;
  notes: string | null;
  due_at: string | null;
  all_day: boolean;
  remind_at: string | null;
  priority: string;
  status: string;
  assigned_to: string | null;
  created_by: string | null;
  customer_id: string | null;
  lead_id: string | null;
  property_id: string | null;
  appointment_id: string | null;
  completed_at: string | null;
  repeat_rule?: string | null;
  repeat_until?: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  customer?: Rel<{ id: string; full_name: string; deleted_at: string | null; anonymized_at: string | null }>;
  property?: Rel<{ id: string; reference_no: string; title: string }>;
};

function toView(r: Row, names: Map<string, string>): TaskView {
  const c = one(r.customer ?? null);
  const p = one(r.property ?? null);
  return {
    id: r.id,
    title: r.title,
    notes: r.notes,
    dueAt: r.due_at,
    allDay: r.all_day,
    remindAt: r.remind_at,
    priority: r.priority as TaskPriority,
    status: r.status as TaskStatus,
    assignedTo: r.assigned_to,
    assigneeName: r.assigned_to ? (names.get(r.assigned_to) ?? 'Eski üye') : null,
    createdBy: r.created_by,
    // Müşteri çağırana görünmüyorsa (RLS) ad gelmez: bağlantı "erişim yok" olarak gösterilir
    customerId: r.customer_id,
    customerName: c?.full_name ?? null,
    ...taskCustomerState(r.customer_id, c),
    leadId: r.lead_id,
    propertyId: r.property_id,
    propertyLabel: p ? `${p.reference_no} · ${p.title}` : null,
    appointmentId: r.appointment_id,
    completedAt: r.completed_at,
    repeat: (r.repeat_rule ?? null) as TaskRepeat | null,
    repeatUntil: r.repeat_until ?? null,
    version: r.version,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

/** Görev modülü okunur mu (paket okunur kümesinde ve CRM okuma yetkisi) */
export function canReadTasks(ctx: Pick<OrgContext, 'hasFeature' | 'can'>): boolean {
  return ctx.can('leads.read') && ctx.hasFeature('crm.tasks');
}

/** Yeni görev / düzenleme (yazılabilir paket + yetki). Abonelik kısıtı ayrıca veritabanında. */
export function canWriteTasks(ctx: Pick<OrgContext, 'can' | 'canUseFeature'>): boolean {
  return ctx.can('leads.create') && ctx.canUseFeature('crm.tasks');
}

/** Tamamla / iptal (kısıtlı abonelikte de açık; okunur paket yeterli) */
export function canCloseTasks(ctx: Pick<OrgContext, 'can' | 'hasFeature'>): boolean {
  return ctx.can('leads.update') && ctx.hasFeature('crm.tasks');
}

export interface TaskAccess {
  available: boolean;
  read: boolean;
  write: boolean;
  close: boolean;
  /** Görev sorumlusunu belirleyebilir mi (yalnız sahip / yönetici; 'Tümü' görünürlüğü devretme hakkı vermez) */
  assignOthers: boolean;
  /** Ofisin tüm görevlerini görür mü (sahip / yönetici ya da 'Tümü' görünürlüğü): sorumluya göre süzme */
  seesAll: boolean;
  members: Member[];
  /** Görev başına işlem kararı için (task-actions.ts; veritabanı kuralının aynası) */
  actor: TaskActor;
}

/**
 * Abonelik yazmaya açık mı (org_entitlement.can_write). crm_save_task ve yeniden açma, ilke açıkken kısıtlı abonelikte
 * reddeder; düğmeler de buna göre gizlenir. Okunamazsa (fonksiyon yok / geçici hata) true: karar yine veritabanındadır.
 */
export async function orgCanWrite(ctx: OrgContext): Promise<boolean> {
  const { data, error } = await ctx.supabase.rpc('org_entitlement', { p_org: ctx.org.id });
  if (error) return true;
  return data?.[0]?.can_write !== false;
}

/** Oturumdan görev aktörü: rol yetkileri, ofisin görünürlük ayarı ve paket durumu */
export function taskActorFor(ctx: OrgContext, scope: AgentScope, canWrite = true): TaskActor {
  return {
    userId: ctx.user.id,
    role: ctx.role,
    scope,
    leadsRead: ctx.can('leads.read'),
    leadsCreate: ctx.can('leads.create'),
    leadsUpdate: ctx.can('leads.update'),
    packageReadable: ctx.hasFeature('crm.tasks'),
    packageWritable: ctx.canUseFeature('crm.tasks') && canWrite,
  };
}

/**
 * Tekrar sütunları bu veritabanında var mı; okunamazsa alan gizlenir. Olumlu yanıt kısa süre saklanır: geçiş geri alınırsa çalışan
 * sunucu en geç bu süre sonunda alanı göndermeyi bırakır.
 */
const REPEAT_TTL_MS = 60_000;
let repeatSeenAt = 0;
async function hasRepeat(ctx: OrgContext): Promise<boolean> {
  if (repeatSeenAt && Date.now() - repeatSeenAt < REPEAT_TTL_MS) return true;
  const { error } = await ctx.supabase.from('tasks').select('repeat_rule').limit(1);
  if (!error) repeatSeenAt = Date.now();
  return !error;
}

export async function getTaskAccess(ctx: OrgContext): Promise<TaskAccess> {
  const read = canReadTasks(ctx);
  if (!read)
    return { available: false, read: false, write: false, close: false, assignOthers: false, seesAll: false, members: [], actor: taskActorFor(ctx, 'own') };
  const [mode, members, canWrite, repeat] = await Promise.all([getCrmMode(ctx), getMembers(ctx), orgCanWrite(ctx), hasRepeat(ctx)]);
  // assignOthers: mode.canAssign = sahip / yönetici (task-actions.ts isTaskManager ile aynı); görev başına karar actor ile
  const actor = { ...taskActorFor(ctx, mode.scope, canWrite), repeat };
  return { available: true, read, write: canWriteTasks(ctx), close: canCloseTasks(ctx), assignOthers: mode.canAssign, seesAll: mode.seesAll, members, actor };
}

/**
 * T-13 · Sorumlusuz görevi üstlenmenin çekirdeği (sunucu eylemi claimTask yetki / paket denetiminden sonra çağırır).
 * Yalnız sorumlu alanı gönderilir ve değeri HER ZAMAN oturumdaki kullanıcıdır; içerik alanlarına dokunulmaz. Kural
 * veritabanında (crm_save_task: görünürlük + yazılabilir paket + açık görev; danışman yalnız sorumlusuz görevi KENDİNE alır;
 * sürüm uyuşmazsa version_conflict). Dönüş: görevin yeni sürümü.
 */
export async function claimTaskAs(ctx: Pick<OrgContext, 'supabase' | 'user'>, id: string, version: number): Promise<number> {
  if (!isUuid(id)) throw new NotFoundError();
  const v = z.number().int().min(1).parse(version);
  const { data, error } = await ctx.supabase.rpc('crm_save_task', {
    p_id: id,
    p_version: v,
    p_request: null,
    p_data: { assigned_to: ctx.user.id } as never,
  });
  assertNoDbError(error);
  const r = (data ?? {}) as { version?: number };
  return Number(r.version ?? v + 1);
}

export interface TaskFilters {
  status?: 'open' | 'done' | 'cancelled' | 'all';
  /** 'me' | 'none' | kullanıcı kimliği | undefined (tümü) */
  assignee?: string;
  due?: 'overdue' | 'today' | 'week' | 'none';
  priority?: TaskPriority;
  q?: string;
  customerId?: string;
  leadId?: string;
  propertyId?: string;
  sort?: 'due' | 'priority' | 'created';
  /** Tek görev (bildirimden gelinen) */
  id?: string;
  limit?: number;
}

function cleanQuery(q: string | undefined): string | undefined {
  const c = (q ?? '')
    .replace(/[^\p{L}\p{N}\s.-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return c.length >= 2 ? c : undefined;
}

export async function listTasks(ctx: OrgContext, f: TaskFilters): Promise<{ available: boolean; tasks: TaskView[]; truncated: boolean }> {
  if (!canReadTasks(ctx)) return { available: false, tasks: [], truncated: false };
  const limit = Math.min(Math.max(f.limit ?? 200, 1), 500);
  const today = localDate(new Date());
  const query = (columns: string) => {
    let q = ctx.supabase.from('tasks').select(columns as typeof SELECT).eq('organization_id', ctx.org.id);
    const status = f.status ?? 'open';
    if (status !== 'all') q = q.eq('status', status);
    if (f.assignee === 'me') q = q.eq('assigned_to', ctx.user.id);
    else if (f.assignee === 'none') q = q.is('assigned_to', null);
    else if (f.assignee && isUuid(f.assignee)) q = q.eq('assigned_to', f.assignee);
    if (f.id && isUuid(f.id)) q = q.eq('id', f.id);
    if (f.priority) q = q.eq('priority', f.priority);
    if (f.customerId && isUuid(f.customerId)) q = q.eq('customer_id', f.customerId);
    if (f.leadId && isUuid(f.leadId)) q = q.eq('lead_id', f.leadId);
    if (f.propertyId && isUuid(f.propertyId)) q = q.eq('property_id', f.propertyId);
    const term = cleanQuery(f.q);
    if (term) q = q.filter('title', 'imatch', turkishPattern(term));
    // Gün süzgeçleri yerel (İstanbul) gün sınırıyla; saatli gecikme ayrıca istemci tarafında kesinleşir (dueState)
    if (f.due === 'overdue') q = q.lt('due_at', new Date().toISOString());
    else if (f.due === 'today') q = q.gte('due_at', dayStartIso(today)).lt('due_at', dayStartIso(addDays(today, 1)));
    else if (f.due === 'week') q = q.lt('due_at', dayStartIso(addDays(today, 7)));
    else if (f.due === 'none') q = q.is('due_at', null);
    if (f.sort === 'created') q = q.order('created_at', { ascending: false });
    else if (f.sort === 'priority') q = q.order('priority', { ascending: true }).order('due_at', { ascending: true, nullsFirst: false });
    else q = q.order('due_at', { ascending: true, nullsFirst: false }).order('created_at', { ascending: false });
    return q.limit(limit + 1);
  };
  let { data, error } = await query(REPEAT_SELECT);
  if (error?.code === '42703') ({ data, error } = await query(SELECT));
  if (error) {
    if (isLegacy(error)) return { available: false, tasks: [], truncated: false };
    throw error;
  }
  const names = new Map((await getMembers(ctx)).map((m) => [m.id, m.name]));
  let rows = (data ?? []) as unknown as Row[];
  // 'priority' metin sırası (high < low < normal) yerine anlamlı sıra
  if (f.sort === 'priority') {
    const rank: Record<string, number> = { high: 0, normal: 1, low: 2 };
    rows = [...rows].sort((a, b) => (rank[a.priority] ?? 1) - (rank[b.priority] ?? 1));
  }
  // Tüm gün görev "bugün" günü boyunca gecikmiş sayılmaz (saat sorgusu gün başını geçmiş sayar)
  if (f.due === 'overdue') rows = rows.filter((r) => !r.all_day || localDate(r.due_at!) < today);
  return { available: true, tasks: rows.slice(0, limit).map((r) => toView(r, names)), truncated: rows.length > limit };
}

export async function getTaskEvents(ctx: OrgContext, taskId: string): Promise<TaskEventView[]> {
  if (!canReadTasks(ctx) || !isUuid(taskId)) return [];
  const { data } = await readOrThrow(
    'Görev geçmişi',
    ctx.supabase
      .from('task_events')
      .select('id, version, action, changes, changed_by, created_at')
      .eq('task_id', taskId)
      .order('version', { ascending: false })
      .limit(100),
    { pendingSchema: true },
  );
  const names = new Map((await getMembers(ctx)).map((m) => [m.id, m.name]));
  return (data ?? []).map((e) => ({
    id: e.id,
    version: e.version,
    action: e.action,
    changes: (e.changes ?? {}) as Record<string, unknown>,
    changedBy: e.changed_by,
    changedByName: e.changed_by ? (names.get(e.changed_by) ?? 'Eski üye') : 'Sistem',
    createdAt: e.created_at,
  }));
}
