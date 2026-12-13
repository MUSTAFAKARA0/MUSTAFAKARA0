-- P2-E AN 03 · PARÇA 3/3 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin if not exists (select 1 from pg_proc where proname = 'crm_analytics' and pronamespace = 'public'::regnamespace) then raise exception 'DUR: önce PARÇA 2 çalıştırılmalı'; end if; end $sira$;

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
