-- =============================================================================
-- Formlar ve hız sınırları (FS) (supabase/pending/20270615000002_form_safety.sql) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Çıktıyı saklayın; 04 ile karşılaştırılır. Yalnız özet ve sayı yazar.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET şema sürümü' as ad,
         (case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end) as deger
  union all
  select 2, 'KAYDET submit_lead gövde özeti',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)')), 'yok')
  union all
  select 3, 'KAYDET submit_search_request gövde özeti',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_search_request(uuid,text,text,text,text,jsonb,boolean,boolean,uuid,text,text)')), 'yok')
  union all
  select 4, 'KAYDET submit_platform_lead gövde özeti',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_platform_lead(text,text,text,text,text,text,text,boolean,text,text)')), 'yok')
  union all
  select 5, 'KAYDET auth_password_reset_allowed gövde özeti',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.auth_password_reset_allowed(text,text)')), 'yok')
  union all
  select 6, 'KAYDET müşteri / talep sayısı',
         (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text
) durum
order by sira;
