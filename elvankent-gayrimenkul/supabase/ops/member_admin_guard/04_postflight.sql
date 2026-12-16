-- =============================================================================
-- Ekip yönetimi: yönetici başka yöneticiyi yönetemez (supabase/pending/20270315000001_member_admin_guard.sql, MG) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'organization_members_admin_guard: definer, boş search_path, istemci çalıştıramaz, gövde özeti · tetikleyici (güncelleme ve silmeden önce, satır başına)' as kontrol,
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.organization_members_admin_guard()')), 'yok') as deger,
         case when (to_regprocedure('public.organization_members_admin_guard()') is not null and (select prosecdef from pg_proc where oid = to_regprocedure('public.organization_members_admin_guard()')) and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.organization_members_admin_guard()')), 'yok') = 'ba9efc9052fb8a51827f559d39006d45' and (select count(*) from pg_trigger t where t.tgname = 'organization_members_admin_guard' and not t.tgisinternal and t.tgrelid = to_regclass('public.organization_members') and t.tgenabled = 'O' and t.tgtype = 27) = 1 and not has_function_privilege('anon', to_regprocedure('public.organization_members_admin_guard()'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.organization_members_admin_guard()'), 'execute')) then 'TAMAM' else 'HATA: beklenen durum değil (05 ile geri alın ya da inceleyin)' end as durum
  union all
  select 2, 'Üye / yönetici sayısı (02 satır 2 ile AYNI olmalı)', (select count(*) from public.organization_members)::text || ' / ' || (select count(*) from public.organization_members where role = 'admin')::text, 'BİLGİ'
  union all
  select 3, 'karay_schema_version() (değişmemeli)', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ'
) kontroller
order by sira;
