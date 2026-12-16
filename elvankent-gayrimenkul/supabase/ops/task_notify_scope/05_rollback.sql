-- =============================================================================
-- Görev bildirimi ve sabah özeti: görev görünürlüğüyle aynı kural — 5/5 GERİ DÖNÜŞ (20270322000001_task_notify_scope.sql'i geri alır)
--
-- crm_sync_my_notifications ve tasks_after_write P2-C1 (20261229000001_tasks_today.sql), digest_compose P2-C2 (20270105000001_calendar_digest.sql)
-- tanımına BİREBİR döner; G-6 YENİDEN oluşur (müşterisi devredilen eski sorumlu görev bildirimi ve sabah özeti sayısı alır).
-- Hiçbir veri silinmez; daha önce silinmiş bildirim satırları geri gelmez (zamanlı olanlar eşitlemede yeniden üretilir).
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

create or replace function public.crm_sync_my_notifications()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_today date := public.crm_local_date(now());
  v_n integer;
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into public.notifications (organization_id, user_id, kind, entity_id, dedupe_key)
  select t.organization_id, v_uid, x.kind, t.id, x.kind || ':' || t.id || ':' || x.stamp
    from public.tasks t
    cross join lateral (
      select 'task_reminder'::text as kind, extract(epoch from t.remind_at)::bigint::text as stamp
       where t.remind_at is not null and t.remind_at <= now() and t.remind_at > now() - interval '7 days'
      union all
      -- Gecikme: görev başına son tarih değişmedikçe bir kez (her gün yeniden değil)
      select 'task_overdue', extract(epoch from t.due_at)::bigint::text
       where t.due_at is not null
         and ((t.all_day and public.crm_local_date(t.due_at) < v_today) or (not t.all_day and t.due_at < now()))
      union all
      select 'task_due', v_today::text
       where t.due_at is not null and public.crm_local_date(t.due_at) = v_today
         and (t.all_day or t.due_at >= now())
    ) x
   where t.assigned_to = v_uid and t.status = 'open'
     and t.organization_id in (select public.crm_task_org_ids(false))
     and t.organization_id in (select public.user_org_ids('leads.read'))
     -- Var olan bildirim sınırdan önce elenir: eski gecikmeler yeni hatırlatmaları açlıkta bırakmaz
     and not exists (select 1 from public.notifications n where n.user_id = v_uid and n.dedupe_key = x.kind || ':' || t.id || ':' || x.stamp)
   order by t.due_at desc nulls last
   limit 200
  on conflict (user_id, dedupe_key) do nothing;

  delete from public.notifications n
   where n.user_id = v_uid
     and ((n.read_at is not null and n.read_at < now() - interval '30 days') or n.created_at < now() - interval '90 days');

  select count(*) into v_n from public.notifications n
   where n.user_id = v_uid and n.read_at is null
     and n.organization_id in (select public.member_org_ids())
     and (n.kind not like 'task\_%' or n.organization_id in (select public.crm_task_org_ids(false)));
  return v_n;
end;
$$;
revoke all on function public.crm_sync_my_notifications() from public, anon;
grant execute on function public.crm_sync_my_notifications() to authenticated;

create or replace function public.digest_compose(p_run bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.digest_runs;
  v_today date;
  v_start timestamptz;
  v_end timestamptz;
  v_tasks boolean;
  v_leads boolean;
  v_appts boolean;
  v_all boolean;
  v_pool boolean;
  v_role text;
  v_scope text;
  v jsonb;
begin
  select * into r from public.digest_runs d where d.id = p_run and d.status = 'sending';
  if not found or not public.digest_eligible(r.user_id, r.organization_id) then
    return null;
  end if;
  -- Kimlik taklidi YOK: yetki ve görünürlük açık kullanıcıyla hesaplanır (oturum AAL'sine bağlı yardımcılar kullanılmaz;
  -- iki adımlı doğrulamalı sahip / yöneticiler de özet alır). Ölçütler P2-A crm_scope / tasks_read politikalarının ALT kümesidir.
  select m.role::text into v_role from public.organization_members m
   where m.user_id = r.user_id and m.organization_id = r.organization_id and m.status = 'active';
  select coalesce(cs.agent_scope, 'own') into v_scope from public.crm_settings cs where cs.organization_id = r.organization_id;
  v_scope := coalesce(v_scope, 'own');

  v_today := r.local_date;
  v_start := (v_today::timestamp at time zone 'Europe/Istanbul');
  v_end := ((v_today + 1)::timestamp at time zone 'Europe/Istanbul');
  v_leads := exists (select 1 from public.role_permissions rp where rp.role::text = v_role and rp.permission = 'leads.read');
  v_appts := exists (select 1 from public.role_permissions rp where rp.role::text = v_role and rp.permission = 'appointments.read')
             and exists (select 1 from public.org_feature_set_core(r.organization_id) f where f.feature_key = 'crm.appointments');
  v_tasks := v_leads and exists (select 1 from public.org_feature_set_core(r.organization_id) f where f.feature_key = 'crm.tasks');
  v_all := v_role in ('owner', 'admin') or v_scope = 'all';
  v_pool := v_scope = 'own_pool';

  select jsonb_build_object(
    'org', (select coalesce(s.display_name, o.name) from public.organizations o
              left join public.organization_settings s on s.organization_id = o.id where o.id = r.organization_id),
    'tasks_enabled', v_tasks,
    'overdue_tasks', case when v_tasks then (
        select count(*) from public.tasks t
         where t.organization_id = r.organization_id and t.assigned_to = r.user_id and t.status = 'open' and t.due_at is not null
           and ((t.all_day and t.due_at < v_start) or (not t.all_day and t.due_at < now()))) else 0 end,
    'today_tasks', case when v_tasks then (
        select count(*) from public.tasks t
         where t.organization_id = r.organization_id and t.assigned_to = r.user_id and t.status = 'open'
           and t.due_at >= v_start and t.due_at < v_end) else 0 end,
    'priority_tasks', case when v_tasks then (
        select count(*) from public.tasks t
         where t.organization_id = r.organization_id and t.assigned_to = r.user_id and t.status = 'open' and t.priority = 'high') else 0 end,
    'today_appointments', case when v_appts then (
        select count(*) from public.appointments a
         where a.organization_id = r.organization_id and a.assigned_to = r.user_id
           and a.status in ('requested', 'confirmed') and a.scheduled_at >= v_start and a.scheduled_at < v_end) else 0 end,
    'new_leads', case when v_leads then (
        select count(*) from public.leads l
         where l.organization_id = r.organization_id and l.deleted_at is null and l.status = 'new'
           and (v_all or l.assigned_to = r.user_id or (l.assigned_to is null and v_pool))) else 0 end,
    'follow_ups', case when v_leads then (
        select count(*) from public.leads l
         where l.organization_id = r.organization_id and l.deleted_at is null
           and l.status not in ('closed', 'cancelled') and l.next_follow_up_at < v_end
           and (v_all or l.assigned_to = r.user_id)) else 0 end
  ) into v;
  return v;
end;
$$;
revoke all on function public.digest_compose(bigint) from public, anon, authenticated;
grant execute on function public.digest_compose(bigint) to service_role;

create or replace function public.tasks_after_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.notifications n where n.entity_id = old.id and n.kind like 'task\_%';
    return null;
  end if;
  if new.assigned_to is not null and new.status = 'open'
     and new.assigned_to is distinct from (select auth.uid())
     and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to) then
    insert into public.notifications (organization_id, user_id, kind, entity_id, dedupe_key, actor_id)
    values (new.organization_id, new.assigned_to, 'task_assigned', new.id, 'task_assigned:' || new.id || ':' || new.version, (select auth.uid()))
    on conflict (user_id, dedupe_key) do nothing;
  end if;
  return null;
end;
$$;
revoke all on function public.tasks_after_write() from public, anon, authenticated;

drop function if exists public.crm_task_visible_to_user(uuid, uuid, uuid);

drop function if exists public.digest_task_visible(uuid, uuid, uuid, boolean, boolean);
drop function if exists public.crm_visible_customer_ids(uuid[]);

do $kontrol$
begin
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_sync_my_notifications()')), 'yok') <> 'debc0cfb496973b474616f2c3257f4ac' or coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.digest_compose(bigint)')), 'yok') <> '566878efd3f8c12941163b1056ef6482' or coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.tasks_after_write()')), 'yok') <> 'd0109a620156926cd6b9e18e73447857' then
    raise exception 'KONTROL: geri dönüş sonrası gövde özetleri önceki tanımla aynı değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

notify pgrst, 'reload schema';
commit;
