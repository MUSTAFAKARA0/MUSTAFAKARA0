-- P2-E AN 03 · PARÇA 2/3 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin if not exists (select 1 from pg_proc where proname = '_crm_an_closing' and pronamespace = 'public'::regnamespace) then raise exception 'DUR: önce PARÇA 1 çalıştırılmalı'; end if; end $sira$;

-- -----------------------------------------------------------------------------
-- (2) Satış analitiği
-- -----------------------------------------------------------------------------
create or replace function public.crm_analytics(p_org uuid, p_from date, p_to date, p_as_of timestamptz, p_scope text default 'office')
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  w record;
  v_uid uuid := (select auth.uid());
  v_mine boolean := coalesce(p_scope, 'office') = 'mine';
  v_since timestamptz;
  v_tasks boolean;
  v_pipe_since timestamptz;
  r jsonb;
begin
  if coalesce(p_scope, 'office') not in ('office', 'mine') then
    raise exception 'invalid_scope' using errcode = '22023';
  end if;
  select * into w from public._crm_an_window(p_org, p_from, p_to, p_as_of, 'analytics.conversion');
  v_since := public._crm_an_integrity_since();
  v_tasks := exists (select 1 from public.org_feature_set(p_org) f where f.feature_key = 'crm.tasks');
  select min(e.created_at) into v_pipe_since from public.lead_stage_events e where e.organization_id = p_org;

  with base as (
    select l.id, l.source::text as source, l.created_at, l.stage_id as cur_stage, l.outcome as cur_outcome, l.customer_id, l.assigned_to
      from public.leads l
     where l.organization_id = p_org and l.deleted_at is null
       and l.created_at >= w.w_start and l.created_at < w.w_end
       and (not v_mine or l.assigned_to = v_uid)
  ),
  -- as_of anındaki durum: as_of öncesi son aşama olayı; olay yoksa ilk olayın çıkış aşaması (oluşturulduğu aşama) ya da
  -- hiç olayı olmayan (P2-B öncesi) talepte güncel aşama / sonuç
  -- Küme tabanlı (talep başına ayrı arama yok): kohortun aşama olayları bir kez okunur
  ev as (
    select e.lead_id, e.to_stage_id, e.from_stage_id, e.outcome, e.created_at, e.id
      from public.lead_stage_events e join base b on b.id = e.lead_id
     where e.organization_id = p_org
  ),
  ev_last as (
    select distinct on (lead_id) lead_id, to_stage_id, outcome from ev where created_at < p_as_of order by lead_id, created_at desc, id desc
  ),
  ev_first as (
    select distinct on (lead_id) lead_id, from_stage_id from ev order by lead_id, created_at, id
  ),
  cohort as (
    select b.id, b.source, b.created_at, b.customer_id, b.assigned_to,
           case when le.lead_id is not null then le.to_stage_id when fe.lead_id is not null then fe.from_stage_id else b.cur_stage end as stage_id,
           case when fe.lead_id is not null then fe.from_stage_id else b.cur_stage end as initial_stage,
           case when le.lead_id is not null then le.outcome when fe.lead_id is not null then null else b.cur_outcome end as outcome
      from base b left join ev_last le on le.lead_id = b.id left join ev_first fe on fe.lead_id = b.id
  ),
  first_contact as (
    select c.id, f.at
      from cohort c
      left join (select a.lead_id, min(a.created_at) as at
                   from public.lead_activities a join base b on b.id = a.lead_id
                  where a.organization_id = p_org and a.kind in ('call', 'whatsapp', 'email', 'meeting') and a.created_by is not null
                    and a.created_at >= b.created_at and a.created_at < p_as_of
                  group by a.lead_id) f on f.lead_id = c.id
  ),
  resp as (
    select c.id, c.outcome, f.at, extract(epoch from f.at - c.created_at) / 3600.0 as h from cohort c join first_contact f on f.id = c.id
  ),
  appt as (
    select c.id,
           -- Randevu durumu as_of anına göre: oluşturma / iptal / tamamlanma zamanları (zaman yoksa güncel durum)
           exists (select 1 from public.appointments ap where ap.lead_id = c.id and ap.created_at < p_as_of
                     and not (ap.status = 'cancelled' and coalesce(ap.cancelled_at, ap.updated_at) < p_as_of)) as booked,
           exists (select 1 from public.appointments ap where ap.lead_id = c.id and ap.status = 'completed'
                     and coalesce(ap.completed_at, ap.updated_at) < p_as_of) as done
      from cohort c
  ),
  closing as (
    select x.* from public._crm_an_closing(p_org, w.w_start, w.w_end) x where not v_mine or x.assigned_to = v_uid
  ),
  stages as (
    select s.id, s.name, s.kind, s.sort_order, s.system_key
      from public.pipeline_stages s
     where s.organization_id = p_org and (s.archived_at is null or exists (select 1 from cohort c where c.stage_id = s.id))
  ),
  reached as (
    select distinct c.id as lead_id, s.id as stage_id
      from cohort c
      join stages s on s.id = c.initial_stage
    union
    select distinct c.id, s.id
      from cohort c
      join stages s on s.id = c.stage_id
    union
    select distinct e.lead_id, e.to_stage_id from ev e where e.to_stage_id is not null and e.created_at < p_as_of
  ),
  open_stages as (
    select s.*, row_number() over (order by s.sort_order, s.name) as pos from stages s where s.kind = 'open'
  ),
  -- Talep başına tek satır: ulaştığı açık aşama sıraları ve kazanmaya ulaşıp ulaşmadığı (huni tek geçişte, O(aşama × talep))
  lead_set as (
    select r.lead_id, coalesce(array_agg(os.pos) filter (where os.pos is not null), '{}') as pos,
           coalesce(max(os.pos), 0) as mx, bool_or(s.kind = 'won') as won
      from reached r join stages s on s.id = r.stage_id left join open_stages os on os.id = s.id
     group by r.lead_id
  ),
  -- Aşama başına tek geçiş: ulaşan, önceki aşamadan gelen (ortak küme) ve "sonrasına ulaşan"
  per_stage as (
    select u.p, count(*) as reached, count(*) filter (where u.p - 1 = any (ls.pos)) as from_prev,
           count(*) filter (where ls.mx > u.p or ls.won) as reached_and_later
      from lead_set ls cross join lateral unnest(ls.pos) as u (p)
     group by u.p
  ),
  -- Atlayan = sonrasına (daha ileri açık aşama ya da kazanma) ulaşan − bu aşamaya da ulaşmış olanlar
  funnel as (
    select os.pos, os.id, os.name, os.system_key,
           coalesce(ps.reached, 0) as reached, coalesce(ps.from_prev, 0) as from_prev, coalesce(pp.reached, 0) as prev_reached,
           (select count(*) from lead_set ls where ls.mx > os.pos or ls.won) - coalesce(ps.reached_and_later, 0) as skipped
      from open_stages os
      left join per_stage ps on ps.p = os.pos
      left join per_stage pp on pp.p = os.pos - 1
  ),
  -- Görev durumu as_of anına göre: tamamlanma / iptal zamanı as_of'tan önceyse; aksi halde açık
  tasks_in as (
    select case when t.completed_at is not null and t.completed_at < p_as_of then 'done'
                when t.status = 'cancelled' and t.status_changed_at < p_as_of then 'cancelled'
                else 'open' end as status,
           t.completed_at,
           case when t.all_day then ((public.crm_local_date(t.due_at) + 1)::timestamp at time zone 'Europe/Istanbul') else t.due_at end as due_end
      from public.tasks t
     where v_tasks and t.organization_id = p_org and t.due_at is not null
       and (not v_mine or t.assigned_to = v_uid)
       and case when t.all_day then public.crm_local_date(t.due_at) >= p_from and public.crm_local_date(t.due_at) <= p_to
                else t.due_at >= w.w_start and t.due_at < (p_to + 1)::timestamp at time zone 'Europe/Istanbul' end
       and t.created_at < p_as_of
  )
  select jsonb_build_object(
    'as_of', p_as_of,
    'window', jsonb_build_object('from', p_from, 'to', p_to, 'start', w.w_start, 'end', w.w_end),
    'scope', coalesce(p_scope, 'office'),
    'data_since', jsonb_build_object('activity_integrity', v_since, 'pipeline_events', v_pipe_since),
    'cohort', jsonb_build_object(
      'leads', (select count(*) from cohort),
      'customers', (select count(distinct customer_id) from cohort),
      'unanswered_open', (select count(*) from resp where at is null and outcome is null),
      'closed_without_contact', (select count(*) from resp where at is null and outcome is not null),
      'response_hours', public._crm_an_stat((select array_agg(h) from resp where at is not null)),
      'response_unverified', (select count(*) from resp where at is not null and (v_since is null or at < v_since)),
      'response_buckets', jsonb_build_object(
        'lt1h', (select count(*) from resp where h < 1), 'h1_4', (select count(*) from resp where h >= 1 and h < 4),
        'h4_24', (select count(*) from resp where h >= 4 and h < 24), 'gt24h', (select count(*) from resp where h >= 24),
        'none', (select count(*) from resp where at is null)),
      'contacted', public._crm_an_ratio((select count(*) from first_contact f where f.at is not null), (select count(*) from cohort)),
      'appointment', public._crm_an_ratio((select count(*) from appt where booked), (select count(*) from cohort)),
      'appointment_completed', public._crm_an_ratio((select count(*) from appt where done), (select count(*) from cohort)),
      'won_to_date', public._crm_an_ratio((select count(*) from cohort where outcome = 'won'), (select count(*) from cohort))
    ),
    'sources', coalesce((
      select jsonb_agg(jsonb_build_object(
               'source', x.source, 'leads', x.n,
               'appointment', public._crm_an_ratio(x.appt, x.n),
               'won', public._crm_an_ratio(x.won, x.n)) order by x.n desc, x.source)
        from (select c.source, count(*) as n, count(*) filter (where a.booked) as appt, count(*) filter (where c.outcome = 'won') as won
                from cohort c join appt a on a.id = c.id group by c.source) x), '[]'::jsonb),
    'funnel', jsonb_build_object(
      'stages', coalesce((select jsonb_agg(jsonb_build_object(
                   'id', f.id, 'name', f.name, 'system_key', f.system_key, 'reached', f.reached, 'skipped', f.skipped,
                   'from_previous', case when f.pos = 1 then null else public._crm_an_ratio(f.from_prev, f.prev_reached) end)
                   order by f.pos) from funnel f), '[]'::jsonb),
      'won', (select count(*) from cohort where outcome = 'won'),
      'lost', (select count(*) from cohort where outcome = 'lost'),
      'open', (select count(*) from cohort where outcome is null)
    ),
    'closing', jsonb_build_object(
      'won', (select count(*) from closing where outcome = 'won'),
      'lost', (select count(*) from closing where outcome = 'lost'),
      'win_rate', public._crm_an_ratio((select count(*) from closing where outcome = 'won'), (select count(*) from closing)),
      'days_to_win', public._crm_an_stat((select array_agg(extract(epoch from closed_at - created_at) / 86400.0) from closing where outcome = 'won')),
      'lost_reasons', coalesce((select jsonb_agg(jsonb_build_object('reason', z.reason, 'count', z.n) order by z.n desc, z.reason)
                                  from (select coalesce(lost_reason, 'unspecified') as reason, count(*) as n from closing where outcome = 'lost' group by 1) z), '[]'::jsonb)
    ),
    'tasks', case when not v_tasks then null else jsonb_build_object(
      'due', (select count(*) from tasks_in where status <> 'cancelled'),
      'on_time', (select count(*) from tasks_in where status = 'done' and completed_at < due_end),
      'late', (select count(*) from tasks_in where status = 'done' and completed_at >= due_end),
      'overdue_open', (select count(*) from tasks_in where status = 'open' and due_end <= p_as_of),
      'not_yet_due', (select count(*) from tasks_in where status = 'open' and due_end > p_as_of),
      'cancelled', (select count(*) from tasks_in where status = 'cancelled'),
      'on_time_rate', public._crm_an_ratio(
         (select count(*) from tasks_in where status = 'done' and completed_at < due_end),
         (select count(*) from tasks_in where status <> 'cancelled' and (status = 'done' or due_end <= p_as_of))))
    end
  ) into r;
  return r;
end;
$$;

commit;
select 'PARÇA 2/3 TAMAM' as durum;
