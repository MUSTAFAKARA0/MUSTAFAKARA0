-- =============================================================================
-- Platform yöneticisi MFA zorunluluğu (supabase/pending/20261206000001_platform_admin_mfa.sql, P1-A, K) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET require_platform_admin_mfa sütunu var mı' as ad, (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings' and column_name = 'require_platform_admin_mfa'))::text as deger
  union all
  select 2, 'KAYDET is_super_admin() gövde özeti', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.is_super_admin()')), 'yok')
  union all
  select 3, 'KAYDET şema sürümü',
         case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok'
              else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
