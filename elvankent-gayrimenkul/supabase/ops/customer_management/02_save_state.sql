-- =============================================================================
-- Müşteri yönetimi ve danışman görünürlüğü (supabase/pending/20261209000001_customer_management.sql, P2-A, CM) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET crm_settings var mı' as ad, (to_regclass('public.crm_settings') is not null)::text as deger
  union all
  select 2, 'KAYDET entitlement_edit_guard gövde özeti (FM: 341d07237a29137e15635ee6d83d3b40)', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.entitlement_edit_guard()')), 'yok')
  union all
  select 3, 'KAYDET aa2 tetikleyicisi: customers / appointments',
         coalesce((select string_agg(c.relname || ': ' || pg_get_triggerdef(t.oid), ' · ' order by c.relname) from pg_trigger t join pg_class c on c.oid = t.tgrelid
                    where t.tgname = 'aa2_entitlement_edit_guard' and c.relnamespace = 'public'::regnamespace and c.relname in ('customers', 'appointments')), 'yok')
  union all
  select 4, 'KAYDET müşteri / talep / randevu sayısı', (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text || ' / ' || (select count(*) from public.appointments)::text
  union all
  select 5, 'KAYDET şema sürümü',
         case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok'
              else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
