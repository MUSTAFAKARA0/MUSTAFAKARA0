-- =============================================================================
-- Müşteri devri tek işlemde (supabase/pending/20270201000001_customer_assign.sql, P2-F, CA) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'crm_assign_customer: invoker (RLS ve kurallar geçerli), oturum açmış kullanıcı çalıştırır, ziyaretçi çalıştıramaz, gövde özeti' as kontrol,
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_assign_customer(uuid,uuid,uuid)')), 'yok') as deger,
         case when (to_regprocedure('public.crm_assign_customer(uuid,uuid,uuid)') is not null and not (select prosecdef from pg_proc where oid = to_regprocedure('public.crm_assign_customer(uuid,uuid,uuid)')) and has_function_privilege('authenticated', 'public.crm_assign_customer(uuid,uuid,uuid)', 'execute') and not has_function_privilege('anon', 'public.crm_assign_customer(uuid,uuid,uuid)', 'execute') and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_assign_customer(uuid,uuid,uuid)')) is not distinct from 'e2ea784b5bb99135593aa26a7fe16b0c') then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Yeni tablo yok · müşteri / talep / randevu sayısı (02 satır 2 ile AYNI olmalı)', (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text || ' / ' || (select count(*) from public.appointments)::text, 'BİLGİ'
  union all
  select 3, 'karay_schema_version() (değişmemeli)', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ'
) kontroller
order by sira;
