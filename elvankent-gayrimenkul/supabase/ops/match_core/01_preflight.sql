-- =============================================================================
-- KARAYS Match çekirdeği (supabase/pending/20270208000001_match_core.sql, P3-1, MC) — 1/5 ÖN KONTROL (KAPI)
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
  select 3, 'Ön koşul: P2-D arama kriterleri, P2-C1 yerel gün, abonelik ve paket fonksiyonları, match.core anahtarı', (to_regclass('public.search_criteria') is not null and to_regclass('public.search_criteria_locations') is not null and to_regprocedure('public.crm_local_date(timestamp with time zone)') is not null and to_regprocedure('public.org_entitlement(uuid)') is not null and to_regprocedure('public.org_feature_set(uuid)') is not null and exists (select 1 from public.feature_catalog where key = 'match.core'))::text,
         case when (to_regclass('public.search_criteria') is not null and to_regclass('public.search_criteria_locations') is not null and to_regprocedure('public.crm_local_date(timestamp with time zone)') is not null and to_regprocedure('public.org_entitlement(uuid)') is not null and to_regprocedure('public.org_feature_set(uuid)') is not null and exists (select 1 from public.feature_catalog where key = 'match.core')) then 'TAMAM' else 'DUR: önce search_criteria, tasks_today, subscription_entitlements, feature_matrix' end
  union all
  select 4, 'Paket matrisi: match.core yalnız Profesyonel ve Kurumsal', (select string_agg(plan_id, ', ' order by plan_id) from public.plan_features where feature_key = 'match.core'),
         case when (select string_agg(plan_id, ', ' order by plan_id) from public.plan_features where feature_key = 'match.core') = 'kurumsal, profesyonel' then 'TAMAM' else 'DUR: paket matrisi beklenen değil' end
  union all
  select 5, 'MC uygulanmış mı — crm_match_for_criteria  [KAYDET]', (to_regprocedure('public.crm_match_for_criteria(uuid,boolean)') is not null)::text,
         case when to_regprocedure('public.crm_match_for_criteria(uuid,boolean)') is not null then 'BİLGİ: zaten var; 03 yeniden kurar' else 'TAMAM (henüz yok)' end
  union all
  select 6, 'Kriter / ilan / müşteri sayısı (veri değişmez)', (select count(*) from public.search_criteria)::text || ' / ' || (select count(*) from public.properties)::text || ' / ' || (select count(*) from public.customers)::text, 'BİLGİ'
) kontroller
order by sira;
