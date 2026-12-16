-- =============================================================================
-- Görev yetkisi: okuma = yazma, görme ≠ devretme (supabase/pending/20270308000001_task_scope.sql, TS) — 1/5 ÖN KONTROL (KAPI)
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
  select 3, 'Ön koşul: P2-C1 görevler (tasks), P2-A görünürlük (crm_customer_visible, crm_pool_org_ids) ve atama kuralı (crm_manager_org_ids)', (to_regclass('public.tasks') is not null and to_regprocedure('public.crm_manager_org_ids()') is not null and to_regprocedure('public.crm_customer_visible(uuid)') is not null and to_regprocedure('public.crm_pool_org_ids()') is not null)::text,
         case when (to_regclass('public.tasks') is not null and to_regprocedure('public.crm_manager_org_ids()') is not null and to_regprocedure('public.crm_customer_visible(uuid)') is not null and to_regprocedure('public.crm_pool_org_ids()') is not null) then 'TAMAM' else 'DUR: önce tasks_today ve assignment_scope runbook''ları' end
  union all
  select 4, 'crm_save_task gövdesi  [KAYDET]', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_save_task(uuid,integer,uuid,jsonb)')), 'yok'), case when coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_save_task(uuid,integer,uuid,jsonb)')), 'yok') = 'e7f9667cb3fa280c52be5b568f3aef7d' then 'TAMAM (P2-C1 tanımı)' when coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_save_task(uuid,integer,uuid,jsonb)')), 'yok') = '514d2494274d0ec423f2c8bf0f6cfb9a' then 'BİLGİ: TS zaten uygulanmış' else 'DUR: crm_save_task gövdesi beklenen P2-C1 tanımı değil; uygulamadan önce farkı inceleyin' end
  union all
  select 5, 'crm_set_task_status gövdesi  [KAYDET]', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_set_task_status(uuid,integer,text)')), 'yok'), case when coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_set_task_status(uuid,integer,text)')), 'yok') = '5e20c6601231732f5f11553029a87180' then 'TAMAM (P2-C1 tanımı)' when coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_set_task_status(uuid,integer,text)')), 'yok') = 'e186ee3b948c9ddc476ca4847454dfc5' then 'BİLGİ: TS zaten uygulanmış' else 'DUR: crm_set_task_status gövdesi beklenen P2-C1 tanımı değil; uygulamadan önce farkı inceleyin' end
  union all
  select 6, 'TS uygulanmış mı — crm_task_visible  [KAYDET]', (to_regprocedure('public.crm_task_visible(uuid,uuid,uuid,uuid)') is not null)::text, case when to_regprocedure('public.crm_task_visible(uuid,uuid,uuid,uuid)') is null then 'TAMAM (henüz yok)' else 'BİLGİ: zaten var' end
  union all
  select 7, 'Görev / görev geçmişi sayısı (veri değişmez)', (select count(*) from public.tasks)::text || ' / ' || (select count(*) from public.task_events)::text, 'BİLGİ'
  union all
  select 8, 'Sorumlusuz açık görev sayısı · "Tümü" görünürlüğündeki ofis sayısı (davranışı değişen kayıtlar)', (select count(*) from public.tasks where assigned_to is null and status = 'open')::text || ' · ' || (select count(*) from public.crm_settings where agent_scope = 'all')::text, 'BİLGİ'
) kontroller
order by sira;
