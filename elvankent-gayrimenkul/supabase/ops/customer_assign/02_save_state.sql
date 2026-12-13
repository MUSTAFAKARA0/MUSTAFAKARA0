-- =============================================================================
-- Müşteri devri tek işlemde (supabase/pending/20270201000001_customer_assign.sql, P2-F, CA) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET crm_assign_customer var mı' as ad, (to_regprocedure('public.crm_assign_customer(uuid,uuid,uuid)') is not null)::text as deger
  union all
  select 2, 'KAYDET müşteri / talep / randevu sayısı', (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text || ' / ' || (select count(*) from public.appointments)::text
  union all
  select 3, 'KAYDET şema sürümü', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
