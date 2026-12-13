-- =============================================================================
-- Etkinlik kaydı bütünlüğü ve talep devri kaydı (supabase/pending/20270115000001_activity_integrity.sql, P2-E, AI) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET devir kaydı (zz_lead_assignment_log) var mı' as ad, exists (select 1 from pg_trigger where tgrelid = to_regclass('public.leads') and tgname = 'zz_lead_assignment_log' and not tgisinternal)::text as deger
  union all
  select 2, 'KAYDET müşteri / talep / etkinlik sayısı', (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text || ' / ' || (select count(*) from public.lead_activities)::text
  union all
  select 3, 'KAYDET en son talep güncellemesi · en son etkinlik', coalesce((select max(updated_at)::text from public.leads), '—') || ' · ' || coalesce((select max(created_at)::text from public.lead_activities), '—')
  union all
  select 4, 'KAYDET şema sürümü', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
