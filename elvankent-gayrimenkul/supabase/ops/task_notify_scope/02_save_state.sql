-- =============================================================================
-- Görev bildirimi ve sabah özeti: görev görünürlüğüyle aynı kural (supabase/pending/20270322000001_task_notify_scope.sql, TN) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET crm_sync_my_notifications · digest_compose · tasks_after_write gövde özeti' as ad, coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_sync_my_notifications()')), 'yok') || ' · ' || coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.digest_compose(bigint)')), 'yok') || ' · ' || coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.tasks_after_write()')), 'yok') as deger
  union all
  select 2, 'KAYDET digest_task_visible var mı', (to_regprocedure('public.digest_task_visible(uuid,uuid,uuid,boolean,boolean)') is not null)::text
  union all
  select 3, 'KAYDET görev / bildirim / sabah özeti çalıştırması sayısı', (select count(*) from public.tasks)::text || ' / ' || (select count(*) from public.notifications)::text || ' / ' || (select count(*) from public.digest_runs)::text
  union all
  select 4, 'KAYDET görev bildirimi sayısı', (select count(*) from public.notifications where kind like 'task\_%')::text
  union all
  select 5, 'KAYDET şema sürümü', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
