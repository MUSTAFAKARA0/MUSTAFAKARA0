-- =============================================================================
-- Talep Radar boşluk (supabase/pending/20270517000001_demand_radar_gap.sql, P5-3, DRG) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET crm_radar_gap var mı' as ad, (to_regprocedure('public.crm_radar_gap(uuid,jsonb)') is not null)::text as deger
  union all
  select 2, 'KAYDET paket satırı / katalog satırı sayısı', (select count(*) from public.plan_features)::text || ' / ' || (select count(*) from public.feature_catalog)::text
  union all
  select 3, 'KAYDET müşteri / kriter / ilan sayısı', (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.search_criteria)::text || ' / ' || (select count(*) from public.properties)::text
  union all
  select 4, 'KAYDET şema sürümü', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
