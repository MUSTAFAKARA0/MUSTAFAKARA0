-- =============================================================================
-- Talep Radar listesi (supabase/pending/20270626000001_demand_radar_list.sql, DRL) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET crm_radar_customers var mı' as ad, (to_regprocedure('public.crm_radar_customers(uuid,jsonb,text,date,date,integer,integer)') is not null)::text as deger
  union all
  select 2, 'KAYDET paket satırı / katalog satırı sayısı', (select count(*) from public.plan_features)::text || ' / ' || (select count(*) from public.feature_catalog)::text
  union all
  select 3, 'KAYDET müşteri / kriter sayısı', (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.search_criteria)::text
  union all
  select 4, 'KAYDET şema sürümü', coalesce(case when to_regprocedure('public.karay_schema_version()') is null then null else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'fonksiyon yok')
) durum
order by sira;
