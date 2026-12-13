-- =============================================================================
-- KARAYS Match çekirdeği (supabase/pending/20270208000001_match_core.sql, P3-1, MC) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET crm_match_for_criteria var mı' as ad, (to_regprocedure('public.crm_match_for_criteria(uuid,boolean)') is not null)::text as deger
  union all
  select 2, 'KAYDET kriter / ilan / müşteri sayısı', (select count(*) from public.search_criteria)::text || ' / ' || (select count(*) from public.properties)::text || ' / ' || (select count(*) from public.customers)::text
  union all
  select 3, 'KAYDET şema sürümü', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
