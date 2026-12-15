-- =============================================================================
-- KARAYS Match olayları ve bildirimler (supabase/pending/20270222000001_match_events.sql, P3-2, ME) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)' else 'İşaret yok (canlı ya da işaretsiz kopya)' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu?' as durum
  union all
  select 2, 'Şema sürümü — karay_schema_version()  [KAYDET]', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         case when (to_regprocedure('public.karay_schema_version()') is not null and (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) >= '20261018000001') then 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' else 'DUR: şema sürümü eski' end
  union all
  select 3, 'Ön koşul: P3-1 (match_core), P2-C1 bildirimler, P2-A görünürlük, abonelik ve paket fonksiyonları', (to_regprocedure('public.crm_match_for_criteria(uuid,boolean)') is not null and to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)') is not null and to_regclass('public.notifications') is not null and to_regprocedure('public.crm_task_org_ids(boolean)') is not null and to_regprocedure('public.org_feature_set_core(uuid)') is not null and to_regprocedure('public.org_entitlement_core(uuid)') is not null and to_regprocedure('public.crm_customer_visible(uuid)') is not null)::text,
         case when (to_regprocedure('public.crm_match_for_criteria(uuid,boolean)') is not null and to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)') is not null and to_regclass('public.notifications') is not null and to_regprocedure('public.crm_task_org_ids(boolean)') is not null and to_regprocedure('public.org_feature_set_core(uuid)') is not null and to_regprocedure('public.org_entitlement_core(uuid)') is not null and to_regprocedure('public.crm_customer_visible(uuid)') is not null) then 'TAMAM' else 'DUR: önce match_core, tasks_today, customer_management, subscription_entitlements, feature_matrix' end
  union all
  select 4, 'Bildirim türleri kısıtı (P2-C1)', coalesce((select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = to_regclass('public.notifications') and c.conname = 'notifications_kind_check'), 'yok'),
         case when (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = to_regclass('public.notifications') and c.conname = 'notifications_kind_check') is null then 'DUR: notifications_kind_check yok' else 'BİLGİ' end
  union all
  select 5, 'ME uygulanmış mı — match_events  [KAYDET]', (to_regclass('public.match_events') is not null)::text,
         case when to_regclass('public.match_events') is not null then 'BİLGİ: zaten var; 03 yeniden kurar (tablolar ve satırlar korunur)' else 'TAMAM (henüz yok)' end
  union all
  select 6, 'Kriter / ilan / müşteri / bildirim sayısı (veri değişmez)', (select count(*) from public.search_criteria)::text || ' / ' || (select count(*) from public.properties)::text || ' / ' || (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.notifications)::text, 'BİLGİ'
) kontroller
order by sira;
