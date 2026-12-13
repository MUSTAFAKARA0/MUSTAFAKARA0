-- =============================================================================
-- CRM analitik (supabase/pending/20270115000002_crm_analytics.sql, P2-E, AN) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET crm_analytics var mı' as ad, (to_regprocedure('public.crm_analytics(uuid,date,date,timestamp with time zone,text)') is not null)::text as deger
  union all
  select 2, 'KAYDET müşteri / talep / etkinlik sayısı', (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text || ' / ' || (select count(*) from public.lead_activities)::text
  union all
  select 3, 'KAYDET paket satırı sayısı (plan_features)', (select count(*) from public.plan_features)::text
  union all
  select 4, 'KAYDET şema sürümü', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
