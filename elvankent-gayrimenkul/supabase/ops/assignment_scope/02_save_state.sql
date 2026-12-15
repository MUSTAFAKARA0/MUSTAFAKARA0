-- =============================================================================
-- Atama yetkisi: görme ≠ devretme (supabase/pending/20270215000001_assignment_scope.sql, AS) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET crm_scope_guard gövde özeti' as ad, coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_scope_guard()')), 'yok') as deger
  union all
  select 2, 'KAYDET müşteri / talep / randevu sayısı', (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text || ' / ' || (select count(*) from public.appointments)::text
  union all
  select 3, 'KAYDET şema sürümü', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
