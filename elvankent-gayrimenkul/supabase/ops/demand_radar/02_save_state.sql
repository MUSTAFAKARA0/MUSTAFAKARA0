-- =============================================================================
-- Talep Radar (supabase/pending/20270510000001_demand_radar.sql, P5-1, DR) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET crm_radar var mı' as ad, (to_regprocedure('public.crm_radar(uuid,jsonb)') is not null)::text as deger
  union all
  select 2, 'KAYDET paket satırı sayısı (plan_features)', (select count(*) from public.plan_features)::text
  union all
  select 3, 'KAYDET katalog satırı sayısı (feature_catalog)', (select count(*) from public.feature_catalog)::text
  union all
  select 4, 'KAYDET ofise özel analytics.demand hakkı (org_feature_grants)', (select count(*) from public.org_feature_grants where feature_key = 'analytics.demand')::text
  union all
  select 5, 'KAYDET müşteri / kriter / kriter geçmişi sayısı', (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.search_criteria)::text || ' / ' || (select count(*) from public.search_criteria_events)::text
  union all
  select 6, 'KAYDET şema sürümü', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
