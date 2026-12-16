-- =============================================================================
-- Görev bildirimi ve sabah özeti: görev görünürlüğüyle aynı kural (supabase/pending/20270322000001_task_notify_scope.sql, TN) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)' else 'İşaret yok (canlı ya da işaretsiz kopya)' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu?' as durum
  union all
  select 2, 'Şema sürümü — karay_schema_version()  [KAYDET]', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         case when (to_regprocedure('public.karay_schema_version()') is not null and (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) >= '20261018000001') then 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' else 'DUR: şema sürümü en az 20261018000001 olmalı' end
  union all
  select 3, 'Ön koşul: P2-C1 görevler ve bildirimler, P2-C2 sabah özeti (digest_runs), görev yetkisi (crm_task_visible_for)', (to_regclass('public.tasks') is not null and to_regclass('public.notifications') is not null and to_regclass('public.digest_runs') is not null and to_regprocedure('public.crm_task_visible_for(uuid,uuid,uuid,uuid,uuid,uuid[],uuid[])') is not null and to_regprocedure('public.crm_all_org_ids()') is not null and to_regprocedure('public.crm_pool_org_ids()') is not null and to_regprocedure('public.crm_linked_customer_ids()') is not null)::text,
         case when (to_regclass('public.tasks') is not null and to_regclass('public.notifications') is not null and to_regclass('public.digest_runs') is not null and to_regprocedure('public.crm_task_visible_for(uuid,uuid,uuid,uuid,uuid,uuid[],uuid[])') is not null and to_regprocedure('public.crm_all_org_ids()') is not null and to_regprocedure('public.crm_pool_org_ids()') is not null and to_regprocedure('public.crm_linked_customer_ids()') is not null) then 'TAMAM' else 'DUR: önce tasks_today, calendar_digest ve task_scope runbook''ları' end
  union all
  select 4, 'crm_sync_my_notifications gövdesi  [KAYDET]', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_sync_my_notifications()')), 'yok'), case when coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_sync_my_notifications()')), 'yok') = 'debc0cfb496973b474616f2c3257f4ac' then 'TAMAM (P2-C1 tanımı)' when coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_sync_my_notifications()')), 'yok') = '0a5b363454464a082d04807d0bcea24d' then 'BİLGİ: TN zaten uygulanmış' else 'DUR: crm_sync_my_notifications gövdesi beklenen P2-C1 tanımı değil; uygulamadan önce farkı inceleyin' end
  union all
  select 5, 'digest_compose gövdesi  [KAYDET]', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.digest_compose(bigint)')), 'yok'), case when coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.digest_compose(bigint)')), 'yok') = '566878efd3f8c12941163b1056ef6482' then 'TAMAM (P2-C2 tanımı)' when coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.digest_compose(bigint)')), 'yok') = 'f9224204208ad80b6161c6a942ece3b6' then 'BİLGİ: TN zaten uygulanmış' else 'DUR: digest_compose gövdesi beklenen P2-C2 tanımı değil; uygulamadan önce farkı inceleyin' end
  union all
  select 6, 'TN uygulanmış mı — digest_task_visible  [KAYDET]', (to_regprocedure('public.digest_task_visible(uuid,uuid,uuid,boolean,boolean)') is not null)::text, case when to_regprocedure('public.digest_task_visible(uuid,uuid,uuid,boolean,boolean)') is null then 'TAMAM (henüz yok)' else 'BİLGİ: zaten var' end
  union all
  select 7, 'Görev / bildirim / sabah özeti çalıştırması sayısı (uygulama veri DEĞİŞTİRMEZ)', (select count(*) from public.tasks)::text || ' / ' || (select count(*) from public.notifications)::text || ' / ' || (select count(*) from public.digest_runs)::text, 'BİLGİ'
  union all
  select 8, 'Görev bildirimi sayısı (uygulamadan SONRA, kullanıcılar paneli açtıkça görünmeyen görevlerin bildirimleri silinir)', (select count(*) from public.notifications where kind like 'task\_%')::text, 'BİLGİ'
) kontroller
order by sira;
