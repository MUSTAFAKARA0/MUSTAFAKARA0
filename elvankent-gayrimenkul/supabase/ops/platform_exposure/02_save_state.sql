-- =============================================================================
-- Platform bilgisi ve marka deposu (PB) (supabase/pending/20270615000004_platform_exposure.sql) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Çıktıyı saklayın; 04 ile karşılaştırılır. Yalnız özet ve sayı yazar.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET şema sürümü' as ad,
         (case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end) as deger
  union all
  select 2, 'KAYDET org_plan gövde özeti',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.org_plan(uuid)')), 'yok')
  union all
  select 3, 'KAYDET platform_record_payment_event yetkileri',
         coalesce((select p.proacl::text from pg_proc p where p.oid = to_regprocedure('public.platform_record_payment_event(uuid,text,text,public.payment_event_status,timestamp with time zone,numeric,public.currency_code)')), 'yok')
  union all
  select 4, 'KAYDET marka deposu yazma kuralları',
         (select string_agg(x.policyname || ' using: ' || coalesce(x.qual, '-') || ' check: ' || coalesce(x.with_check, '-'), ' || ' order by x.policyname) from pg_policies x where x.schemaname = 'storage' and x.tablename = 'objects' and x.policyname in ('branding_insert', 'branding_update'))
  union all
  select 5, 'KAYDET site_configs okuma kuralları',
         (select string_agg(x.policyname || ' (' || x.permissive || ')', ' · ' order by x.policyname) from pg_policies x where x.schemaname = 'public' and x.tablename = 'site_configs')
) durum
order by sira;
