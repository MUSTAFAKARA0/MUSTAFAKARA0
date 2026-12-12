-- =============================================================================
-- Görevler, Bugün ve bildirimler — 5/5 GERİ DÖNÜŞ (20261229000001_tasks_today.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). Müşteri, talep, randevu ve aşama verisi DEĞİŞMEZ; görevler,
-- görev geçmişi ve bildirimler silinir. ÖNCE uygulamayı P2-C1 öncesi sürüme döndürün (yeni kod bu tabloları okur).
-- DURUR: görev kaydı varsa (ofis verisi kaybolur) — önce dışa aktarın.
-- Bilinçli geri dönüş için aynı oturumda önce:  set karay.ct_rollback_force = 'evet';
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
begin
  if coalesce(current_setting('karay.ct_rollback_force', true), '') = 'evet' then
    return;
  end if;
  if to_regclass('public.tasks') is not null and (select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.tasks', false, false, '') columns n text path 'n') x limit 1) > 0 then
    raise exception 'DUR: görev kaydı var — önce dışa aktarın (README)';
  end if;
end
$koruma$;

drop trigger if exists audit_logs_task_transfer on public.audit_logs;
drop function if exists public.audit_logs_task_transfer();
drop trigger if exists customers_tasks_follow on public.customers;
drop function if exists public.customers_tasks_follow();
drop trigger if exists zz_notify_assignee on public.leads;
drop trigger if exists zz_notify_assignee on public.appointments;
drop function if exists public.crm_notify_assignee();
drop function if exists public.crm_sync_my_notifications();
drop function if exists public.crm_mark_notifications_read(bigint[]);
drop function if exists public.crm_set_task_status(uuid, integer, text);
drop function if exists public.crm_save_task(uuid, integer, uuid, jsonb);
drop function if exists public._crm_task_event(public.tasks, text, jsonb);
drop table if exists public.notifications;
drop table if exists public.task_events;
drop table if exists public.tasks;
drop function if exists public.tasks_after_write();
drop function if exists public.tasks_guard();
drop function if exists public.crm_task_assignable(uuid, uuid);
drop function if exists public.crm_task_org_ids(boolean);
drop function if exists public.crm_local_date(timestamptz);

notify pgrst, 'reload schema';
commit;
