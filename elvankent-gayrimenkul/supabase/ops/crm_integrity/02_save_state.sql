-- =============================================================================
-- CRM ve üyelik bütünlüğü (CB) (supabase/pending/20270615000003_crm_integrity.sql) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Çıktıyı saklayın; 04 ile karşılaştırılır. Yalnız özet ve sayı yazar.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET şema sürümü' as ad,
         (case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end) as deger
  union all
  select 2, 'KAYDET crm_claim_lead gövde özeti',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_claim_lead(uuid)')), 'yok')
  union all
  select 3, 'KAYDET crm_customer_system_columns_guard gövde özeti',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_customer_system_columns_guard()')), 'yok')
  union all
  select 4, 'KAYDET organization_members_target_guard gövde özeti',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.organization_members_target_guard()')), 'yok')
  union all
  select 5, 'KAYDET tablo yetkileri (customers · leads · appointments)',
         (select string_agg(c.relname || ' ' || coalesce(c.relacl::text, '-'), ' · ' order by c.relname) from pg_class c where c.oid in (to_regclass('public.customers'), to_regclass('public.leads'), to_regclass('public.appointments')))
  union all
  select 6, 'KAYDET müşteri / talep / randevu sayısı',
         (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text || ' / ' || (select count(*) from public.appointments)::text
) durum
order by sira;
