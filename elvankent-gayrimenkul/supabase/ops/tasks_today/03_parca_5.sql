-- P2-C1 03 · PARÇA 5/5 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin if to_regclass('public.crm_notify_assignee') is null and not exists (select 1 from pg_proc where proname = 'crm_notify_assignee' and pronamespace = 'public'::regnamespace) then raise exception 'DUR: önce PARÇA 4 çalıştırılmalı'; end if; end $sira$;

-- -----------------------------------------------------------------------------
-- (7) Devir, birleştirme ve anonimleştirme ile uyum (P2-A fonksiyonları değişmez)
-- -----------------------------------------------------------------------------
-- Devir: P2-A crm_transfer_ownership aynı işlemde 'crm.transferred' denetim kaydı yazar; açık görevler de hedefe geçer
create or replace function public.audit_logs_task_transfer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from uuid;
  v_to uuid;
  r public.tasks;
begin
  begin
    v_from := new.target_id::uuid;
    v_to := nullif(new.metadata ->> 'to', '')::uuid;
  exception when invalid_text_representation then
    return null;
  end;
  if new.organization_id is null or new.actor_id is null or v_from is null or v_from = v_to then
    return null;
  end if;
  -- Hedef etkin üye olmalı (boş: havuza); aksi halde görevler yerinde kalır
  if v_to is not null and not public.crm_task_assignable(new.organization_id, v_to) then
    return null;
  end if;
  for r in
    update public.tasks t set assigned_to = v_to
     where t.organization_id = new.organization_id and t.assigned_to = v_from and t.status = 'open'
    returning t.*
  loop
    perform public._crm_task_event(r, 'transferred', jsonb_build_object('assigned_to', jsonb_build_array(v_from, v_to)));
  end loop;
  return null;
end;
$$;
revoke all on function public.audit_logs_task_transfer() from public, anon, authenticated;

-- Yoğun tablo: tetikleyici yoksa oluşturulur (drop trigger tabloyu okumaya da kilitler; yeniden çalıştırmada kilit alınmaz)
do $g$
begin
  if not exists (select 1 from pg_trigger where tgname = 'audit_logs_task_transfer' and tgrelid = 'public.audit_logs'::regclass) then
    create trigger audit_logs_task_transfer after insert on public.audit_logs
  for each row when (new.action = 'crm.transferred' and new.target_type = 'organization_member')
  execute function public.audit_logs_task_transfer();
  end if;
end;
$g$;

-- Birleştirme: görevler tutulan kayda taşınır. Anonimleştirme: başlık ve not silinir (kişiyi tanıtabilir), açık görev iptal edilir.
create or replace function public.customers_tasks_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.tasks;
begin
  if new.merged_into is not null and old.merged_into is null then
    for r in
      update public.tasks t set customer_id = new.merged_into where t.customer_id = new.id returning t.*
    loop
      perform public._crm_task_event(r, 'merged', jsonb_build_object('customer_id', jsonb_build_array(new.id, new.merged_into)));
    end loop;
  elsif new.anonymized_at is not null and old.anonymized_at is null then
    for r in
      update public.tasks t set title = 'Anonimleştirilmiş görev', notes = null,
             status = case when t.status = 'open' then 'cancelled' else t.status end
       where t.customer_id = new.id
      returning t.*
    loop
      perform public._crm_task_event(r, 'anonymized', '{}'::jsonb);
    end loop;
  elsif new.deleted_at is not null and old.deleted_at is null then
    -- Silinen müşteri: açık görevler iptal edilir (bildirim üretilmez); kalıcı silmede görevler de silinir
    for r in
      update public.tasks t set status = 'cancelled' where t.customer_id = new.id and t.status = 'open' returning t.*
    loop
      perform public._crm_task_event(r, 'cancelled', '{}'::jsonb);
    end loop;
  end if;
  return null;
end;
$$;
revoke all on function public.customers_tasks_follow() from public, anon, authenticated;

-- Yoğun tablo: tetikleyici yoksa oluşturulur (drop trigger tabloyu okumaya da kilitler; yeniden çalıştırmada kilit alınmaz)
do $g$
begin
  if not exists (select 1 from pg_trigger where tgname = 'customers_tasks_follow' and tgrelid = 'public.customers'::regclass) then
    create trigger customers_tasks_follow after update of merged_into, anonymized_at, deleted_at on public.customers
  for each row execute function public.customers_tasks_follow();
  end if;
end;
$g$;

notify pgrst, 'reload schema';


do $kontrol$
begin
  if (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('tasks', 'task_events', 'notifications') and c.relrowsecurity) <> 3
     or not (exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'a1_tasks_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'tasks') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'aa0_entitlement_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'tasks') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'aa1_feature_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'tasks') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'aa2_entitlement_edit_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'tasks') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'tasks_after_write' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'tasks') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'zz_notify_assignee' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'leads') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'zz_notify_assignee' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'appointments') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'customers_tasks_follow' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'customers') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'audit_logs_task_transfer' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'audit_logs'))
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_save_task(uuid,integer,uuid,jsonb)')) is distinct from 'e7f9667cb3fa280c52be5b568f3aef7d'
     or not (not has_table_privilege('authenticated', 'public.tasks', 'insert') and not has_table_privilege('authenticated', 'public.tasks', 'update')
                and not has_table_privilege('authenticated', 'public.tasks', 'delete') and not has_table_privilege('authenticated', 'public.task_events', 'insert')
                and not has_table_privilege('authenticated', 'public.notifications', 'insert') and not has_table_privilege('authenticated', 'public.notifications', 'update')
                and not has_table_privilege('anon', 'public.tasks', 'select') and not has_function_privilege('anon', 'public.crm_save_task(uuid,integer,uuid,jsonb)', 'execute')
                and has_function_privilege('authenticated', 'public.crm_save_task(uuid,integer,uuid,jsonb)', 'execute')) then
    raise exception 'KONTROL: tablolar, tetikleyiciler, fonksiyon gövdesi ya da yetkiler beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;
commit;

-- Sonuç (Supabase SQL Editor ön analizi yeni tabloyu reddettiği için çalışma anında okunur)
select coalesce((select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.tasks', false, false, '') columns n text path 'n') x limit 1), 0) as gorev_sayisi,
       (select count(*) from public.customers) as musteri_sayisi;
