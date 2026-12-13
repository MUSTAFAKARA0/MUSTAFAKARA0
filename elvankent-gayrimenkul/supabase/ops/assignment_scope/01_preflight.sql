-- =============================================================================
-- Atama yetkisi: görme ≠ devretme (supabase/pending/20270215000001_assignment_scope.sql, AS) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)' else 'İşaret yok (canlı ya da işaretsiz kopya)' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu?' as durum
  union all
  select 2, 'Şema sürümü — karay_schema_version()  [KAYDET]', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         case when (to_regprocedure('public.karay_schema_version()') is not null and (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) >= '20261018000001') then 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' else 'DUR: şema sürümü eski' end
  union all
  select 3, 'Ön koşul: P2-A atama kuralı (crm_scope_guard, 3 tabloda tetikleyici) ve crm_all_org_ids', ((select count(*) from pg_trigger where tgname = 'ab_crm_scope_guard' and not tgisinternal and tgrelid in (to_regclass('public.customers'), to_regclass('public.leads'), to_regclass('public.appointments'))) = 3 and to_regprocedure('public.crm_all_org_ids()') is not null)::text,
         case when (select count(*) from pg_trigger where tgname = 'ab_crm_scope_guard' and not tgisinternal and tgrelid in (to_regclass('public.customers'), to_regclass('public.leads'), to_regclass('public.appointments'))) = 3 and to_regprocedure('public.crm_all_org_ids()') is not null then 'TAMAM' else 'DUR: önce customer_management' end
  union all
  select 4, 'crm_scope_guard gövdesi  [KAYDET]', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_scope_guard()')), 'yok'),
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_scope_guard()')) = '9646c494f1aa95618162e12cba18b110' then 'TAMAM (P2-A tanımı)' when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_scope_guard()')) = '1327ffd1a11dd1bfb476f181e994d383' then 'BİLGİ: AS zaten uygulanmış; 03 yeniden kurar' else 'DUR: beklenmeyen tanım' end
  union all
  select 5, '"Tümü" görünürlüğündeki ofis sayısı (etkilenen ofisler)', (select count(*) from public.crm_settings where agent_scope = 'all')::text, 'BİLGİ'
  union all
  select 6, 'Müşteri / talep / randevu sayısı (veri değişmez)', (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text || ' / ' || (select count(*) from public.appointments)::text, 'BİLGİ'
) kontroller
order by sira;
