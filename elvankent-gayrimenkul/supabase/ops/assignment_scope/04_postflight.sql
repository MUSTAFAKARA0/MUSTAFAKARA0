-- =============================================================================
-- Atama yetkisi: görme ≠ devretme (supabase/pending/20270215000001_assignment_scope.sql, AS) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'crm_scope_guard (invoker) yeni gövde · crm_manager_org_ids (yalnız çağıranın sahip / yönetici üyelikleri; ziyaretçi çalıştıramaz) · 3 tetikleyici' as kontrol,
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_scope_guard()')), 'yok') || ' · ' || coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_manager_org_ids()')), 'yok') as deger,
         case when (to_regprocedure('public.crm_manager_org_ids()') is not null and (select prosecdef from pg_proc where oid = to_regprocedure('public.crm_manager_org_ids()')) and not (select prosecdef from pg_proc where oid = to_regprocedure('public.crm_scope_guard()')) and has_function_privilege('authenticated', 'public.crm_manager_org_ids()', 'execute') and not has_function_privilege('anon', 'public.crm_manager_org_ids()', 'execute') and (select count(*) from pg_trigger where tgname = 'ab_crm_scope_guard' and not tgisinternal and tgrelid in (to_regclass('public.customers'), to_regclass('public.leads'), to_regclass('public.appointments'))) = 3 and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_scope_guard()')) is not distinct from '1327ffd1a11dd1bfb476f181e994d383' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_manager_org_ids()')) is not distinct from 'bff1aacd014514e02752847c25a4827a') then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Müşteri / talep / randevu sayısı (02 satır 2 ile AYNI olmalı)', (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text || ' / ' || (select count(*) from public.appointments)::text, 'BİLGİ'
  union all
  select 3, 'karay_schema_version() (değişmemeli)', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ'
) kontroller
order by sira;
