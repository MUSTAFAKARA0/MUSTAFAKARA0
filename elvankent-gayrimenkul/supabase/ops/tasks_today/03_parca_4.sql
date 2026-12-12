-- P2-C1 03 · PARÇA 4/5 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin if to_regclass('public.crm_save_task') is null and not exists (select 1 from pg_proc where proname = 'crm_save_task' and pronamespace = 'public'::regnamespace) then raise exception 'DUR: önce PARÇA 3 çalıştırılmalı'; end if; end $sira$;

-- Durum: tamamla / iptal (kısıtlıda da açık) · yeniden aç (yazılabilir paket + abonelik)
create or replace function public.crm_set_task_status(p_id uuid, p_version integer, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  r public.tasks;
  v_from text;
begin
  if v_uid is null or p_status is null or p_status not in ('open', 'done', 'cancelled') then
    raise exception 'invalid_task' using errcode = '22023';
  end if;
  select * into r from public.tasks t where t.id = p_id for update;
  if r.id is null or not public.has_org_permission(r.organization_id, 'leads.update')
     or r.organization_id not in (select public.crm_task_org_ids(false))
     or not (r.organization_id in (select public.crm_all_org_ids()) or r.assigned_to = v_uid or r.created_by = v_uid
             or (r.assigned_to is null and r.organization_id in (select public.crm_pool_org_ids()))) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_version is null or r.version <> p_version then
    raise exception 'version_conflict' using errcode = 'P0001', hint = 'Görev siz açtıktan sonra değişti. Sayfa yenilendi; tekrar deneyin.';
  end if;
  if r.status = p_status then
    return jsonb_build_object('id', r.id, 'version', r.version, 'status', 'unchanged');
  end if;
  -- Yeniden açma yeni iştir: yazılabilir paket ve abonelik gerekir; anonimleştirilmiş müşterinin görevi açılamaz
  if p_status = 'open' then
    if r.organization_id not in (select public.crm_task_org_ids(true)) then
      raise exception 'plan_feature_missing' using errcode = 'P0001', hint = 'Görev yönetimi paketinizde bulunmuyor.';
    end if;
    if coalesce((select ps.enforce_subscription_policy from public.platform_settings ps where ps.id), false)
       and not coalesce((select e.can_write from public.org_entitlement_core(r.organization_id) e), false) then
      raise exception 'subscription_restricted' using errcode = 'P0001', hint = 'Abonelik kısıtlı: görev yeniden açılamaz.';
    end if;
    if r.customer_id is not null and exists (select 1 from public.customers c where c.id = r.customer_id and (c.deleted_at is not null or c.anonymized_at is not null)) then
      raise exception 'invalid_task' using errcode = '22023', hint = 'Silinmiş ya da anonimleştirilmiş müşterinin görevi yeniden açılamaz.';
    end if;
  end if;
  v_from := r.status;
  update public.tasks t set status = p_status where t.id = r.id;
  select * into r from public.tasks t where t.id = p_id;
  perform public._crm_task_event(r, case p_status when 'done' then 'completed' when 'cancelled' then 'cancelled' else 'reopened' end,
    jsonb_build_object('status', jsonb_build_array(v_from, p_status)));
  return jsonb_build_object('id', r.id, 'version', r.version, 'status', 'updated', 'task_status', r.status);
end;
$$;
revoke all on function public.crm_set_task_status(uuid, integer, text) from public, anon;
grant execute on function public.crm_set_task_status(uuid, integer, text) to authenticated;

-- -----------------------------------------------------------------------------
-- (6) Bildirimler
-- -----------------------------------------------------------------------------
-- Okundu işareti: yalnız kendi bildirimleri (p_ids null → hepsi)
create or replace function public.crm_mark_notifications_read(p_ids bigint[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  if (select auth.uid()) is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.notifications n set read_at = now()
   where n.user_id = (select auth.uid()) and n.read_at is null
     and (p_ids is null or n.id = any (p_ids));
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.crm_mark_notifications_read(bigint[]) from public, anon;
grant execute on function public.crm_mark_notifications_read(bigint[]) to authenticated;

-- Panel açılınca / zil yenilenince: çağırana atanmış açık görevler için hatırlatma, bugün ve gecikme bildirimleri (tekil);
-- eski bildirimler temizlenir (okunmuş 30 gün, tümü 90 gün). Dönüş: okunmamış sayı. Dışarıya e-posta / SMS GÖNDERİLMEZ.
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

-- Talep / randevu bana atandığında (atayan ben değilsem) bildirim; ziyaretçi formu (oturumsuz) atama yapmaz
create or replace function public.crm_notify_assignee()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.assigned_to is null or new.assigned_to is not distinct from (select auth.uid()) then
    return null;
  end if;
  if tg_op = 'UPDATE' and new.assigned_to is not distinct from old.assigned_to then
    return null;
  end if;
  -- Toplu devirde (aynı işlemde) alıcı başına en çok 20 bildirim: zil taşmaz, devir yavaşlamaz
  if (select count(*) from public.notifications n where n.user_id = new.assigned_to and n.created_at = now()) >= 20 then
    return null;
  end if;
  if tg_table_name = 'leads' then
    if new.deleted_at is not null then
      return null;
    end if;
    insert into public.notifications (organization_id, user_id, kind, entity_id, dedupe_key, actor_id)
    values (new.organization_id, new.assigned_to, 'lead_assigned', new.id,
            'lead_assigned:' || new.id || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDDHH24'), (select auth.uid()))
    on conflict (user_id, dedupe_key) do nothing;
  else
    if new.status not in ('requested', 'confirmed') then
      return null;
    end if;
    insert into public.notifications (organization_id, user_id, kind, entity_id, dedupe_key, actor_id)
    values (new.organization_id, new.assigned_to, 'appointment_assigned', new.id,
            'appointment_assigned:' || new.id || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDDHH24'), (select auth.uid()))
    on conflict (user_id, dedupe_key) do nothing;
  end if;
  return null;
end;
$$;
revoke all on function public.crm_notify_assignee() from public, anon, authenticated;

-- Yoğun tablo: tetikleyici yoksa oluşturulur (drop trigger tabloyu okumaya da kilitler; yeniden çalıştırmada kilit alınmaz)
do $g$
begin
  if not exists (select 1 from pg_trigger where tgname = 'zz_notify_assignee' and tgrelid = 'public.leads'::regclass) then
    create trigger zz_notify_assignee after insert or update of assigned_to on public.leads
  for each row execute function public.crm_notify_assignee();
  end if;
end;
$g$;
-- Yoğun tablo: tetikleyici yoksa oluşturulur (drop trigger tabloyu okumaya da kilitler; yeniden çalıştırmada kilit alınmaz)
do $g$
begin
  if not exists (select 1 from pg_trigger where tgname = 'zz_notify_assignee' and tgrelid = 'public.appointments'::regclass) then
    create trigger zz_notify_assignee after insert or update of assigned_to on public.appointments
  for each row execute function public.crm_notify_assignee();
  end if;
end;
$g$;

commit;
select 'PARÇA 4/5 TAMAM' as durum;
