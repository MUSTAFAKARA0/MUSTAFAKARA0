import 'server-only';
import { getT } from '#i18n';
import { TAKVIM } from '@/i18n/tr/panel/takvim';
import { one } from '@/lib/utils';
import type { OrgContext } from '@/platform/auth/session';
import { getMembers, type Member } from './admin-queries';
import { canReadTasks } from './tasks';
import { taskCustomerState } from './task-actions';
import { markConflicts, type CalendarEvent, type CalendarParams, type CalendarRange } from './calendar-schema';

/**
 * P2-C2 · Takvim verisi. YENİ TABLO YOK: randevular (appointments) ve görevler (tasks) çağıranın oturumuyla okunur; kiracı,
 * P2-A görünürlüğü (agent_scope) ve paket kuralları RLS'tedir. Görevler yalnız görev paketi okunurken eklenir.
 * Çakışma yalnız bilgidir (aynı danışmanın üst üste binen etkin randevuları).
 */
const MAX = 500;
const LEGACY = new Set(['42P01', 'PGRST205', 'PGRST204', '42703', 'PGRST200']);

export interface CalendarData {
  events: CalendarEvent[];
  members: Member[];
  tasksAvailable: boolean;
  truncated: boolean;
  error: boolean;
}

type Rel<T> = T | T[] | null;

export async function loadCalendar(ctx: OrgContext, p: CalendarParams, range: CalendarRange, now: Date = new Date()): Promise<CalendarData> {
  const members = await getMembers(ctx);
  const names = new Map(members.map((m) => [m.id, m.name]));
  const tTakvim = getT(TAKVIM);
  const assignee = p.assignee === 'ben' ? ctx.user.id : p.assignee;
  const wantAppts = p.kind !== 'gorev' && ctx.can('appointments.read') && ctx.hasFeature('crm.appointments');
  const tasksAvailable = canReadTasks(ctx);
  const wantTasks = p.kind !== 'randevu' && tasksAvailable;
  const nowIso = now.toISOString();

  const apptStatuses = p.state === 'aktif' ? ['requested', 'confirmed'] : p.state === 'tamamlanan' ? ['completed'] : p.state === 'iptal' ? ['cancelled'] : null;
  const taskStatuses = p.state === 'aktif' ? ['open'] : p.state === 'tamamlanan' ? ['done'] : p.state === 'iptal' ? ['cancelled'] : null;

  const [appts, tasks] = await Promise.all([
    wantAppts
      ? (() => {
          let q = ctx.supabase
            .from('appointments')
            .select(
              'id, scheduled_at, duration_minutes, status, assigned_to, customer_id, lead_id, property_id, updated_at, customer:customers(full_name), property:properties(reference_no, title)',
            )
            .eq('organization_id', ctx.org.id)
            .gte('scheduled_at', range.startIso)
            .lt('scheduled_at', range.endIso)
            .order('scheduled_at')
            .limit(MAX + 1);
          if (apptStatuses) q = q.in('status', apptStatuses as ('requested' | 'confirmed' | 'completed' | 'cancelled')[]);
          if (assignee) q = q.eq('assigned_to', assignee);
          return q;
        })()
      : null,
    wantTasks
      ? (() => {
          let q = ctx.supabase
            .from('tasks')
            .select(
              'id, title, due_at, all_day, status, priority, assigned_to, created_by, customer_id, lead_id, property_id, version, updated_at, customer:customers(full_name, deleted_at, anonymized_at), property:properties(reference_no, title)',
            )
            .eq('organization_id', ctx.org.id)
            .gte('due_at', range.startIso)
            .lt('due_at', range.endIso)
            .order('due_at')
            .limit(MAX + 1);
          if (taskStatuses) q = q.in('status', taskStatuses);
          if (assignee) q = q.eq('assigned_to', assignee);
          return q;
        })()
      : null,
  ]);

  const failed = (r: { error: { code?: string } | null } | null) => Boolean(r?.error && !LEGACY.has(r.error.code ?? ''));
  const events: CalendarEvent[] = [];
  for (const a of (appts?.error ? [] : (appts?.data ?? []).slice(0, MAX)) as {
    id: string;
    scheduled_at: string;
    duration_minutes: number;
    status: string;
    assigned_to: string | null;
    customer_id: string;
    lead_id: string | null;
    property_id: string | null;
    updated_at: string;
    customer: Rel<{ full_name: string }>;
    property: Rel<{ reference_no: string; title: string }>;
  }[]) {
    // Tek biçim (toISOString): karşılaştırmalar ve sıralama metin üzerinden yapılır; PostgREST '+00:00' döndürür
    const start = new Date(a.scheduled_at).toISOString();
    const end = new Date(new Date(a.scheduled_at).getTime() + a.duration_minutes * 60_000).toISOString();
    const c = one(a.customer);
    const pr = one(a.property);
    const active = a.status === 'requested' || a.status === 'confirmed';
    events.push({
      kind: 'appointment',
      id: a.id,
      start,
      end,
      allDay: false,
      title: c?.full_name ? tTakvim('randevuAdi', { ad: c.full_name }) : tTakvim('randevu'),
      status: a.status,
      state: active ? (end < nowIso ? 'overdue' : 'upcoming') : a.status === 'completed' ? 'done' : 'cancelled',
      assignedTo: a.assigned_to,
      assigneeName: a.assigned_to ? (names.get(a.assigned_to) ?? tTakvim('eskiUye')) : null,
      createdBy: null,
      customerId: a.customer_id,
      customerName: c?.full_name ?? null,
      leadId: a.lead_id,
      propertyId: a.property_id,
      propertyLabel: pr ? `${pr.reference_no} · ${pr.title}` : null,
      version: null,
      updatedAt: a.updated_at,
      durationMinutes: a.duration_minutes,
      priority: null,
      conflict: false,
    });
  }
  for (const t of (tasks?.error ? [] : (tasks?.data ?? []).slice(0, MAX)) as {
    id: string;
    title: string;
    due_at: string;
    all_day: boolean;
    status: string;
    priority: string;
    assigned_to: string | null;
    created_by: string | null;
    customer_id: string | null;
    lead_id: string | null;
    property_id: string | null;
    version: number;
    updated_at: string;
    customer: Rel<{ full_name: string; deleted_at: string | null; anonymized_at: string | null }>;
    property: Rel<{ reference_no: string; title: string }>;
  }[]) {
    const c = one(t.customer);
    const pr = one(t.property);
    const start = new Date(t.due_at).toISOString();
    const end = t.all_day ? new Date(new Date(t.due_at).getTime() + 86_400_000).toISOString() : start;
    events.push({
      kind: 'task',
      id: t.id,
      start,
      end,
      allDay: t.all_day,
      title: t.title,
      status: t.status,
      state: t.status === 'done' ? 'done' : t.status === 'cancelled' ? 'cancelled' : end <= nowIso ? 'overdue' : 'upcoming',
      assignedTo: t.assigned_to,
      assigneeName: t.assigned_to ? (names.get(t.assigned_to) ?? tTakvim('eskiUye')) : null,
      createdBy: t.created_by,
      customerId: t.customer_id,
      customerName: c?.full_name ?? null,
      ...taskCustomerState(t.customer_id, c),
      leadId: t.lead_id,
      propertyId: t.property_id,
      propertyLabel: pr ? `${pr.reference_no} · ${pr.title}` : null,
      version: t.version,
      updatedAt: t.updated_at,
      durationMinutes: null,
      priority: t.priority,
      conflict: false,
    });
  }
  return {
    events: markConflicts(events),
    members,
    tasksAvailable,
    truncated: (appts?.data?.length ?? 0) > MAX || (tasks?.data?.length ?? 0) > MAX,
    error: failed(appts) || failed(tasks),
  };
}
