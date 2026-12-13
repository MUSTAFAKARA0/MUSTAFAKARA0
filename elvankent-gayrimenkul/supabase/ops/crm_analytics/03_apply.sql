-- =============================================================================
-- CRM analitik — 3/5 UYGULAMA: supabase/pending/20270115000002_crm_analytics.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Mevcut veri DEĞİŞMEZ. Telefonda SQL Editor büyük dosyada donarsa aynı gövde 03_parca_1…N.sql dosyalarındadır.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 03_apply.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
declare surum text;
begin
  if to_regprocedure('public.karay_schema_version()') is null then
    raise exception 'DUR: karay_schema_version() yok (önceki migration''lar eksik)';
  end if;
  execute 'select public.karay_schema_version()' into surum;
  if surum is null or surum < '20261018000001' then
    raise exception 'DUR: şema sürümü % — en az 20261018000001 gerekir', surum;
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = to_regclass('public.lead_activities') and tgname = 'a0_activity_integrity') then
    raise exception 'DUR: ön koşul eksik — önce activity_integrity (AI) runbook''u';
  end if;
  if not (to_regprocedure('public.has_org_permission(uuid,text)') is not null and to_regprocedure('public.org_feature_set(uuid)') is not null
            and to_regprocedure('public.crm_local_date(timestamp with time zone)') is not null and to_regclass('public.lead_stage_events') is not null
            and to_regclass('public.pipeline_stages') is not null and to_regclass('public.tasks') is not null
            and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings' and column_name = 'activity_integrity_since')) then raise exception 'DUR: çalışma anı bağımlılığı eksik'; end if;
end
$koruma$;

-- ---- 20270115000002_crm_analytics ------------------------------------------------
-- -----------------------------------------------------------------------------
-- (1) Yardımcılar
-- -----------------------------------------------------------------------------
-- Oran: payda < 5 ise oran NULL (yetersiz veri); pay ve payda her zaman döner
create or replace function public._crm_an_ratio(p_num bigint, p_den bigint)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object('num', coalesce(p_num, 0), 'den', coalesce(p_den, 0),
    'rate', case when coalesce(p_den, 0) >= 5 then round(coalesce(p_num, 0)::numeric / p_den, 4) end);
$$;

-- Süre istatistiği (saat / gün): n < 5 ise medyan ve %90 NULL
create or replace function public._crm_an_stat(p_vals double precision[])
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'n', coalesce(cardinality(p_vals), 0),
    'median', case when coalesce(cardinality(p_vals), 0) >= 5
                then (select round(percentile_cont(0.5) within group (order by v)::numeric, 2) from unnest(p_vals) v) end,
    'p90', case when coalesce(cardinality(p_vals), 0) >= 5
             then (select round(percentile_cont(0.9) within group (order by v)::numeric, 2) from unnest(p_vals) v) end);
$$;

-- Etkinlik güvenliği yürürlük anı: platform_settings istemciye kapalı; yalnız bu tek değer okunur
create or replace function public._crm_an_integrity_since()
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select ps.activity_integrity_since from public.platform_settings ps where ps.id;
$$;

-- Ortak denetim + pencere. Hata kodları: forbidden (izin), feature_unavailable (paket), invalid_range (aralık)
create or replace function public._crm_an_window(p_org uuid, p_from date, p_to date, p_as_of timestamptz, p_feature text,
  out w_start timestamptz, out w_end timestamptz)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_org is null or not public.has_org_permission(p_org, 'analytics.read') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.org_feature_set(p_org) f where f.feature_key = p_feature) then
    raise exception 'feature_unavailable' using errcode = 'P0001', hint = 'Bu analiz paketinizde bulunmuyor.';
  end if;
  -- Gelecek referans zamanı kabul edilmez (geçmiş "o günkü görünüm" serbesttir; yalnız çağıranın görebildiği veri)
  if p_from is null or p_to is null or p_as_of is null or p_from > p_to or p_to - p_from > 365 or p_as_of > now() + interval '5 minutes' then
    raise exception 'invalid_range' using errcode = '22023', hint = 'Tarih aralığı en çok 366 gün olabilir.';
  end if;
  w_start := p_from::timestamp at time zone 'Europe/Istanbul';
  w_end := least((p_to + 1)::timestamp at time zone 'Europe/Istanbul', p_as_of);
  if w_end <= w_start then
    raise exception 'invalid_range' using errcode = '22023', hint = 'Dönem henüz başlamadı.';
  end if;
end;
$$;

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

-- -----------------------------------------------------------------------------
-- (3) Ekip analitiği (Kurumsal; sahip / yönetici)
-- -----------------------------------------------------------------------------
create or replace function public.crm_analytics_agents(p_org uuid, p_from date, p_to date, p_as_of timestamptz)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  w record;
  v_since timestamptz;
  v_tasks boolean;
  v_office jsonb;
  r jsonb;
begin
  select * into w from public._crm_an_window(p_org, p_from, p_to, p_as_of, 'analytics.agent_performance');
  if not public.has_org_permission(p_org, 'users.manage') then
    raise exception 'forbidden' using errcode = '42501', hint = 'Ekip karşılaştırmasını yalnız sahip ve yöneticiler görür.';
  end if;
  v_since := public._crm_an_integrity_since();
  v_tasks := exists (select 1 from public.org_feature_set(p_org) f where f.feature_key = 'crm.tasks');

  with base as (
    select l.id, l.created_at, l.outcome as cur_outcome, l.assigned_to
      from public.leads l
     where l.organization_id = p_org and l.deleted_at is null and l.created_at >= w.w_start and l.created_at < w.w_end
  ),
  cohort as (
    select b.id, b.created_at, b.assigned_to,
           case when le.hit then le.outcome when exists (select 1 from public.lead_stage_events e where e.lead_id = b.id) then null else b.cur_outcome end as outcome
      from base b
      left join lateral (select true as hit, e.outcome from public.lead_stage_events e
                          where e.lead_id = b.id and e.created_at < p_as_of order by e.created_at desc, e.id desc limit 1) le on true
  ),
  first_contact as (
    select distinct on (c.id) c.id, c.created_at as lead_at, a.created_at as at, a.created_by as actor
      from cohort c
      join public.lead_activities a on a.lead_id = c.id
     where a.kind in ('call', 'whatsapp', 'email', 'meeting') and a.created_by is not null
       and a.created_at >= c.created_at and a.created_at < p_as_of
     order by c.id, a.created_at, a.id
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
    union all
    select l.id, l.created_at, l.assigned_to, l.outcome, l.lost_reason, l.stage_changed_at
      from public.leads l
     where l.organization_id = p_org and l.deleted_at is null and l.outcome in ('won', 'lost')
       and l.stage_changed_at >= w.w_start and l.stage_changed_at < w.w_end
       and not exists (select 1 from public.lead_stage_events e where e.lead_id = l.id)
  ),
  -- Kapanıştaki sorumlu: yalnız talep etkinlik güvenliği yürürlüğe girdikten SONRA oluşturulduysa (geçmişi eksiksiz) hesaplanır
  closing_owner as (
    select cl.id, cl.outcome,
           case when v_since is not null and cl.created_at >= v_since then
             (select (a.metadata ->> 'to')::uuid from public.lead_activities a
               where a.lead_id = cl.id and a.kind = 'system' and a.metadata ->> 'event' = 'assignment' and a.created_at <= cl.closed_at
               order by a.created_at desc, a.id desc limit 1)
           end as owner_at_close,
           v_since is not null and cl.created_at >= v_since
             and not exists (select 1 from public.lead_activities a where a.lead_id = cl.id and a.kind = 'system' and a.metadata = '{}'::jsonb) as reliable
      from closing cl
  ),
  tasks_in as (
    select t.assigned_to,
           case when t.completed_at is not null and t.completed_at < p_as_of then 'done'
                when t.status = 'cancelled' and t.status_changed_at < p_as_of then 'cancelled'
                else 'open' end as status,
           t.completed_at,
           case when t.all_day then ((public.crm_local_date(t.due_at) + 1)::timestamp at time zone 'Europe/Istanbul') else t.due_at end as due_end
      from public.tasks t
     where v_tasks and t.organization_id = p_org and t.due_at is not null
       and not (t.status = 'cancelled' and t.status_changed_at < p_as_of)
       and case when t.all_day then public.crm_local_date(t.due_at) >= p_from and public.crm_local_date(t.due_at) <= p_to
                else t.due_at >= w.w_start and t.due_at < (p_to + 1)::timestamp at time zone 'Europe/Istanbul' end
       and t.created_at < p_as_of
  ),
  -- Üyeler + üyeliği silinmiş olsa da dönemde kaydı olan kişiler (satır toplamı ofis toplamını tutsun)
  people as (
    select m.user_id as uid, m.status = 'active' as active from public.organization_members m where m.organization_id = p_org
    union
    select x.uid, false from (
      select c.assigned_to as uid from cohort c union select cl.assigned_to from closing cl union select f.actor from first_contact f
      union select t.assigned_to from tasks_in t
    ) x
     where x.uid is not null and not exists (select 1 from public.organization_members m where m.organization_id = p_org and m.user_id = x.uid)
    union select null::uuid, true
  )
  select jsonb_build_object(
    'as_of', p_as_of,
    'window', jsonb_build_object('from', p_from, 'to', p_to, 'start', w.w_start, 'end', w.w_end),
    'data_since', jsonb_build_object('activity_integrity', v_since),
    'rows', coalesce(jsonb_agg(x.row order by (x.uid is null), x.uid), '[]'::jsonb)
  ) into r
  from (
    select p.uid, jsonb_build_object(
      'user_id', p.uid,
      'active', p.active,
      -- Güncel sorumluya göre (etiket: "güncel sorumlu")
      'leads', (select count(*) from cohort c where c.assigned_to is not distinct from p.uid),
      'unanswered_open', (select count(*) from cohort c where c.assigned_to is not distinct from p.uid and c.outcome is null
                            and not exists (select 1 from first_contact f where f.id = c.id)),
      'appointment', public._crm_an_ratio(
         (select count(*) from cohort c where c.assigned_to is not distinct from p.uid
            and exists (select 1 from public.appointments ap where ap.lead_id = c.id and ap.created_at < p_as_of
                          and not (ap.status = 'cancelled' and coalesce(ap.cancelled_at, ap.updated_at) < p_as_of))),
         (select count(*) from cohort c where c.assigned_to is not distinct from p.uid)),
      'won_current', (select count(*) from closing cl where cl.outcome = 'won' and cl.assigned_to is not distinct from p.uid),
      'lost_current', (select count(*) from closing cl where cl.outcome = 'lost' and cl.assigned_to is not distinct from p.uid),
      -- Kapanıştaki sorumluya göre: yalnız güvenilir geçmişi olan kapanışlar
      'won_at_close', case when p.uid is null then null else (select count(*) from closing_owner co where co.reliable and co.outcome = 'won' and co.owner_at_close = p.uid) end,
      -- İlk yanıt: teması KAYDEDEN kişiye
      'first_contacts', case when p.uid is null then null else (select count(*) from first_contact f where f.actor = p.uid) end,
      'response_hours', case when p.uid is null then null else public._crm_an_stat(
         (select array_agg(extract(epoch from f.at - f.lead_at) / 3600.0) from first_contact f where f.actor = p.uid)) end,
      'tasks', case when not v_tasks or p.uid is null then null else jsonb_build_object(
         'on_time', public._crm_an_ratio(
            (select count(*) from tasks_in t where t.assigned_to = p.uid and t.status = 'done' and t.completed_at < t.due_end),
            (select count(*) from tasks_in t where t.assigned_to = p.uid and (t.status = 'done' or t.due_end <= p_as_of))),
         'overdue_open', (select count(*) from tasks_in t where t.assigned_to = p.uid and t.status = 'open' and t.due_end <= p_as_of)) end
    ) as row
    from people p
    -- Pasif üye yalnız dönemde kaydı varsa listelenir
    where p.active or p.uid is null
       or exists (select 1 from cohort c where c.assigned_to = p.uid)
       or exists (select 1 from closing cl where cl.assigned_to = p.uid)
       or exists (select 1 from first_contact f where f.actor = p.uid)
  ) x;
  -- Ofis toplamı: Satış fonksiyonunun ofis kapsamıyla aynı hesap (tutarlılık)
  v_office := public.crm_analytics(p_org, p_from, p_to, p_as_of, 'office');
  return r || jsonb_build_object('office', jsonb_build_object('cohort', v_office -> 'cohort', 'closing', v_office -> 'closing'));
end;
$$;

revoke all on function public._crm_an_ratio(bigint, bigint) from public, anon;
revoke all on function public._crm_an_stat(double precision[]) from public, anon;
revoke all on function public._crm_an_integrity_since() from public, anon;
grant execute on function public._crm_an_integrity_since() to authenticated;
revoke all on function public._crm_an_window(uuid, date, date, timestamptz, text) from public, anon;
revoke all on function public.crm_analytics(uuid, date, date, timestamptz, text) from public, anon;
revoke all on function public.crm_analytics_agents(uuid, date, date, timestamptz) from public, anon;
grant execute on function public._crm_an_ratio(bigint, bigint) to authenticated;
grant execute on function public._crm_an_stat(double precision[]) to authenticated;
grant execute on function public._crm_an_window(uuid, date, date, timestamptz, text) to authenticated;
grant execute on function public.crm_analytics(uuid, date, date, timestamptz, text) to authenticated;
grant execute on function public.crm_analytics_agents(uuid, date, date, timestamptz) to authenticated;

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not (to_regprocedure('public._crm_an_ratio(bigint,bigint)') is not null and to_regprocedure('public._crm_an_stat(double precision[])') is not null and to_regprocedure('public._crm_an_integrity_since()') is not null and to_regprocedure('public._crm_an_window(uuid,date,date,timestamp with time zone,text)') is not null and to_regprocedure('public.crm_analytics(uuid,date,date,timestamp with time zone,text)') is not null and to_regprocedure('public.crm_analytics_agents(uuid,date,date,timestamp with time zone)') is not null) or not (not (select prosecdef from pg_proc where oid = to_regprocedure('public.crm_analytics(uuid,date,date,timestamp with time zone,text)')) and not (select prosecdef from pg_proc where oid = to_regprocedure('public.crm_analytics_agents(uuid,date,date,timestamp with time zone)'))
          and has_function_privilege('authenticated', 'public.crm_analytics(uuid,date,date,timestamp with time zone,text)', 'execute') and has_function_privilege('authenticated', 'public.crm_analytics_agents(uuid,date,date,timestamp with time zone)', 'execute')
          and not has_function_privilege('anon', 'public.crm_analytics(uuid,date,date,timestamp with time zone,text)', 'execute') and not has_function_privilege('anon', 'public.crm_analytics_agents(uuid,date,date,timestamp with time zone)', 'execute')
          and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_analytics(uuid,date,date,timestamp with time zone,text)')) is not distinct from '8c74515a9a07cccc9fe3d8a2b913a933' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_analytics_agents(uuid,date,date,timestamp with time zone)')) is not distinct from 'd88d27871300c2e5fa76ae774227542d') then
    raise exception 'KONTROL: fonksiyonlar, gövde özetleri ya da yetkiler beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

select (select count(*) from public.leads) as talep_sayisi, (select count(*) from public.plan_features) as paket_satiri;
