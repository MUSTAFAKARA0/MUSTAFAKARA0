-- =============================================================================
-- Abonelik ve paket hakları (supabase/pending/20261207000001_subscription_entitlements.sql, P1-C, L) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET subscription_payment_events var mı' as ad, (to_regclass('public.subscription_payment_events') is not null)::text as deger
  union all
  select 2, 'KAYDET active_org_ids() gövde özeti', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.active_org_ids()')), 'yok')
  union all
  select 3, 'KAYDET şema sürümü',
         case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok'
              else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
