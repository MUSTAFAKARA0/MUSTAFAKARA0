-- P2-E AN 03 · PARÇA 2/3 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin if not exists (select 1 from pg_proc where proname = '_crm_an_window' and pronamespace = 'public'::regnamespace) then raise exception 'DUR: önce PARÇA 1 çalıştırılmalı'; end if; end $sira$;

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
  cohort as (
    select b.id, b.source, b.created_at, b.customer_id, b.assigned_to,
           case when le.hit then le.to_stage_id when fe.hit then fe.from_stage_id else b.cur_stage end as stage_id,
           case when fe.hit then fe.from_stage_id else b.cur_stage end as initial_stage,
           case when le.hit then le.outcome when fe.hit then null else b.cur_outcome end as outcome
      from base b
      left join lateral (select true as hit, e.to_stage_id, e.outcome from public.lead_stage_events e
                          where e.lead_id = b.id and e.created_at < p_as_of order by e.created_at desc, e.id desc limit 1) le on true
      left join lateral (select true as hit, e.from_stage_id from public.lead_stage_events e
                          where e.lead_id = b.id order by e.created_at, e.id limit 1) fe on true
  ),
  first_contact as (
    select c.id,
           (select min(a.created_at) from public.lead_activities a
             where a.lead_id = c.id and a.kind in ('call', 'whatsapp', 'email', 'meeting') and a.created_by is not null
               and a.created_at >= c.created_at and a.created_at < p_as_of) as at
      from cohort c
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
  -- Dönemde kapanan: dönem sonundaki (w_end) durum kapalı ve son kapanış olayı dönem içinde. Dönem sonundan sonraki yeniden açma
  -- geçmiş dönemi DEĞİŞTİRMEZ (tekrar üretilebilir). Olayı hiç olmayan (P2-B öncesi) talepte güncel sonuç ve stage_changed_at.
  closing as (
    select l.id, l.created_at, l.assigned_to, x.outcome, x.lost_reason, x.at as closed_at
      from (select distinct e.lead_id from public.lead_stage_events e
             where e.organization_id = p_org and e.outcome in ('won', 'lost') and e.created_at >= w.w_start and e.created_at < w.w_end) k
      join public.leads l on l.id = k.lead_id and l.deleted_at is null
      join lateral (select e.outcome, e.lost_reason, e.created_at as at from public.lead_stage_events e
                     where e.lead_id = l.id and e.created_at < w.w_end order by e.created_at desc, e.id desc limit 1) x on true
     where x.outcome in ('won', 'lost') and x.at >= w.w_start
       and (not v_mine or l.assigned_to = v_uid)
    union all
    select l.id, l.created_at, l.assigned_to, l.outcome, l.lost_reason, l.stage_changed_at
      from public.leads l
     where l.organization_id = p_org and l.deleted_at is null and l.outcome in ('won', 'lost')
       and l.stage_changed_at >= w.w_start and l.stage_changed_at < w.w_end
       and not exists (select 1 from public.lead_stage_events e where e.lead_id = l.id)
       and (not v_mine or l.assigned_to = v_uid)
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
    select distinct e.lead_id, e.to_stage_id
      from public.lead_stage_events e
      join cohort c on c.id = e.lead_id
     where e.to_stage_id is not null and e.created_at < p_as_of
  ),
  open_stages as (
    select s.*, row_number() over (order by s.sort_order, s.name) as pos from stages s where s.kind = 'open'
  ),
  funnel as (
    select os.pos, os.id, os.name, os.system_key,
           (select count(*) from reached r where r.stage_id = os.id) as reached,
           (select count(*) from reached r
             where r.stage_id = os.id
               and exists (select 1 from open_stages p join reached rp on rp.stage_id = p.id and rp.lead_id = r.lead_id where p.pos = os.pos - 1)) as from_prev,
           (select count(*) from open_stages p join reached rp on rp.stage_id = p.id where p.pos = os.pos - 1) as prev_reached,
           -- Atlayan: bu aşamaya hiç girmeden daha sonraki bir açık aşamaya ya da kazanmaya ulaşan
           (select count(distinct r2.lead_id) from reached r2
              join stages s2 on s2.id = r2.stage_id
              left join open_stages o2 on o2.id = s2.id
             where (o2.pos > os.pos or s2.kind = 'won')
               and not exists (select 1 from reached r3 where r3.lead_id = r2.lead_id and r3.stage_id = os.id)) as skipped
      from open_stages os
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
      'unanswered_open', (select count(*) from cohort c join first_contact f on f.id = c.id where f.at is null and c.outcome is null),
      'closed_without_contact', (select count(*) from cohort c join first_contact f on f.id = c.id where f.at is null and c.outcome is not null),
      'response_hours', public._crm_an_stat((select array_agg(extract(epoch from f.at - c.created_at) / 3600.0)
                                               from cohort c join first_contact f on f.id = c.id where f.at is not null)),
      'response_unverified', (select count(*) from first_contact f where f.at is not null and (v_since is null or f.at < v_since)),
      'response_buckets', jsonb_build_object(
        'lt1h', (select count(*) from cohort c join first_contact f on f.id = c.id where f.at - c.created_at < interval '1 hour'),
        'h1_4', (select count(*) from cohort c join first_contact f on f.id = c.id where f.at - c.created_at >= interval '1 hour' and f.at - c.created_at < interval '4 hours'),
        'h4_24', (select count(*) from cohort c join first_contact f on f.id = c.id where f.at - c.created_at >= interval '4 hours' and f.at - c.created_at < interval '24 hours'),
        'gt24h', (select count(*) from cohort c join first_contact f on f.id = c.id where f.at - c.created_at >= interval '24 hours'),
        'none', (select count(*) from first_contact f where f.at is null)),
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
