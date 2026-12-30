import 'server-only';
import { one } from '@/lib/utils';
import { fetchAll } from '@/lib/supabase/fetch-all';
import type { OrgContext } from '@/platform/auth/session';
import { getCrmMode } from './customers';
import { getTaskAccess, listTasks, type TaskAccess, type TaskView } from './tasks';
import { addDays, dayStartIso, dueState, localDate } from './tasks-schema';

/**
 * P2-C1 · Bugün ekranı verisi. Her bölüm kendi yetki ve paket koşuluyla, çağıranın oturumuyla (RLS) okunur; bir bölüm
 * hata verirse (eski şema, geçici hata) yalnız o bölüm "yüklenemedi" olur, ekranın geri kalanı çalışır.
 */
type Rel<T> = T | T[] | null;

export interface TodayLead {
  id: string;
  customerId: string | null;
  customerName: string | null;
  intent: string | null;
  status: string;
  createdAt: string;
  assignedTo: string | null;
  followUpAt: string | null;
  stageChangedAt: string | null;
}

export interface TodayAppointment {
  id: string;
  scheduledAt: string;
  status: string;
  customerId: string | null;
  customerName: string | null;
  propertyId: string | null;
  propertyLabel: string | null;
}

export interface Section<T> {
  ok: boolean;
  items: T[];
  total: number;
}

export interface TodayData {
  today: string;
  access: TaskAccess;
  seesAll: boolean;
  tasks: { ok: boolean; overdue: TaskView[]; today: TaskView[]; priority: TaskView[]; doneToday: number; planned: number };
  appointments: Section<TodayAppointment> | null;
  newLeads: Section<TodayLead> | null;
  followUps: Section<TodayLead> | null;
  stale: Section<TodayLead> | null;
  team: { id: string; name: string; overdue: number; today: number }[] | null;
}

const empty = <T>(): Section<T> => ({ ok: false, items: [], total: 0 });
const STALE_DAYS = 14;

function toLead(r: {
  id: string;
  customer_id: string | null;
  intent: string | null;
  status: string;
  created_at: string;
  assigned_to: string | null;
  next_follow_up_at?: string | null;
  stage_changed_at?: string | null;
  customer?: Rel<{ full_name: string }>;
}): TodayLead {
  return {
    id: r.id,
    customerId: r.customer_id,
    customerName: one(r.customer ?? null)?.full_name ?? null,
    intent: r.intent,
    status: r.status,
    createdAt: r.created_at,
    assignedTo: r.assigned_to,
    followUpAt: r.next_follow_up_at ?? null,
    stageChangedAt: r.stage_changed_at ?? null,
  };
}

export async function getTodayData(ctx: OrgContext): Promise<TodayData> {
  const now = new Date();
  const today = localDate(now);
  const tomorrowStart = dayStartIso(addDays(today, 1));
  const [access, mode] = await Promise.all([getTaskAccess(ctx), getCrmMode(ctx)]);
  const canLeads = ctx.can('leads.read');
  const canAppts = ctx.can('appointments.read') && ctx.hasFeature('crm.appointments');
  const canStages = canLeads && ctx.hasFeature('crm.kanban');
  const LEAD = 'id, customer_id, intent, status, created_at, assigned_to, next_follow_up_at, stage_changed_at, customer:customers(full_name)';

  const [mine, doneToday, teamOpen, appts, newLeads, followUps, stale] = await Promise.all([
    // Bana atanmış açık görevler: gecikmiş, bugün ve öncelikli (yarından sonrası yalnız yüksek öncelik)
    access.read ? listTasks(ctx, { status: 'open', assignee: 'me', sort: 'due', limit: 300 }).catch(() => null) : null,
    access.read
      ? ctx.supabase
          .from('tasks')
          .select('id', { count: 'exact', head: true })
          .eq('organization_id', ctx.org.id)
          .eq('status', 'done')
          .eq('completed_by', ctx.user.id)
          .gte('completed_at', dayStartIso(today))
          .then((r) => (r.error ? null : (r.count ?? 0)))
      : null,
    access.read && mode.seesAll
      ? fetchAll((from, to) =>
          ctx.supabase
            .from('tasks')
            .select('assigned_to, due_at, all_day')
            .eq('organization_id', ctx.org.id)
            .eq('status', 'open')
            .lt('due_at', tomorrowStart)
            .order('id')
            .range(from, to),
        ).then((r) => (r.error ? null : r.data))
      : null,
    canAppts
      ? ctx.supabase
          .from('appointments')
          .select('id, scheduled_at, status, customer_id, property_id, customer:customers(full_name), property:properties(reference_no, title)', {
            count: 'exact',
          })
          .eq('organization_id', ctx.org.id)
          .in('status', ['requested', 'confirmed'])
          .gte('scheduled_at', new Date(now.getTime() - 60 * 60_000).toISOString())
          .lt('scheduled_at', dayStartIso(addDays(today, 3)))
          .order('scheduled_at')
          .limit(8)
      : null,
    canLeads
      ? (() => {
          // Yeni talepler: ofisin tamamını görene hepsi; danışmana atanmamış ve kendisine atanmış olanlar (RLS ayrıca süzer)
          let q = ctx.supabase.from('leads').select(LEAD, { count: 'exact' }).eq('organization_id', ctx.org.id).eq('status', 'new').is('deleted_at', null);
          if (!mode.seesAll) q = q.or(`assigned_to.is.null,assigned_to.eq.${ctx.user.id}`);
          return q.order('created_at', { ascending: false }).limit(6);
        })()
      : null,
    canLeads
      ? ctx.supabase
          .from('leads')
          .select(LEAD, { count: 'exact' })
          .eq('organization_id', ctx.org.id)
          .is('deleted_at', null)
          .not('status', 'in', '(closed,cancelled)')
          .lt('next_follow_up_at', tomorrowStart)
          .order('next_follow_up_at')
          .limit(6)
      : null,
    canStages
      ? ctx.supabase
          .from('leads')
          .select(LEAD, { count: 'exact' })
          .eq('organization_id', ctx.org.id)
          .is('deleted_at', null)
          .is('outcome', null)
          .not('stage_id', 'is', null)
          .lt('stage_changed_at', new Date(now.getTime() - STALE_DAYS * 86_400_000).toISOString())
          .order('stage_changed_at')
          .limit(5)
      : null,
  ]);

  const tasks = mine?.available ? mine.tasks : [];
  const overdue = tasks.filter((t) => dueState(t, now) === 'overdue');
  const dueToday = tasks.filter((t) => dueState(t, now) === 'today');
  const priority = tasks.filter((t) => t.priority === 'high' && dueState(t, now) !== 'overdue' && dueState(t, now) !== 'today').slice(0, 5);

  let team: TodayData['team'] = null;
  if (teamOpen && access.members.length > 1) {
    const by = new Map(access.members.map((m) => [m.id, { id: m.id, name: m.name, overdue: 0, today: 0 }]));
    for (const t of teamOpen) {
      const e = t.assigned_to ? by.get(t.assigned_to) : null;
      if (!e || !t.due_at) continue;
      const s = dueState({ dueAt: t.due_at, allDay: t.all_day, status: 'open' }, now);
      if (s === 'overdue') e.overdue++;
      else if (s === 'today') e.today++;
    }
    team = [...by.values()].filter((e) => e.overdue + e.today > 0).sort((a, b) => b.overdue - a.overdue || b.today - a.today);
  }

  const section = <T>(res: { data: unknown[] | null; error: unknown; count?: number | null } | null, map: (r: never) => T): Section<T> | null => {
    if (!res) return null;
    if (res.error) return empty<T>();
    const items = (res.data ?? []).map((r) => map(r as never));
    return { ok: true, items, total: res.count ?? items.length };
  };

  return {
    today,
    access,
    seesAll: mode.seesAll,
    tasks: {
      ok: (Boolean(mine?.available) && doneToday !== null) || !access.read,
      overdue,
      today: dueToday,
      priority,
      doneToday: doneToday ?? 0,
      planned: overdue.length + dueToday.length + (doneToday ?? 0),
    },
    appointments: section(
      appts,
      (r: {
        id: string;
        scheduled_at: string;
        status: string;
        customer_id: string | null;
        property_id: string | null;
        customer?: Rel<{ full_name: string }>;
        property?: Rel<{ reference_no: string; title: string }>;
      }) => {
        const p = one(r.property ?? null);
        return {
          id: r.id,
          scheduledAt: r.scheduled_at,
          status: r.status,
          customerId: r.customer_id,
          customerName: one(r.customer ?? null)?.full_name ?? null,
          propertyId: r.property_id,
          propertyLabel: p ? `${p.reference_no} · ${p.title}` : null,
        };
      },
    ),
    newLeads: section(newLeads, toLead),
    followUps: section(followUps, toLead),
    stale: section(stale, toLead),
    team,
  };
}
