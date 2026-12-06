-- =============================================================================
-- Platform yöneticisi MFA zorunluluğu (supabase/pending/20261206000001_platform_admin_mfa.sql, P1-A, K) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
with f as (select p.oid, p.prosrc, p.prosecdef, p.proconfig from pg_proc p where p.oid = to_regprocedure('public.is_super_admin()')),
     g as (select p.oid from pg_proc p where p.oid = to_regprocedure('public.platform_admin_mfa_required()'))
select sira, kontrol, deger, durum from (
  select 1 as sira, 'require_platform_admin_mfa: sütun ve güncel değer' as kontrol,
         case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings' and column_name = 'require_platform_admin_mfa') then coalesce((select x.n from xmltable('/table/row' passing query_to_xml('select require_platform_admin_mfa::text as n from public.platform_settings where id', false, false, '') columns n text path 'n') x limit 1), 'satır yok') else 'sütun yok' end as deger,
         case when not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings' and column_name = 'require_platform_admin_mfa') then 'HATA: sütun yok'
              when (select x.n from xmltable('/table/row' passing query_to_xml('select require_platform_admin_mfa::text as n from public.platform_settings where id', false, false, '') columns n text path 'n') x limit 1) = 'true' then 'TAMAM (zorunlu)'
              else 'UYARI: bayrak kapalı (yalnız acil durumda; README)' end as durum
  union all
  select 2, 'Bayrak kilidi tetikleyicisi (platform_settings üzerinde, etkin)',
         (exists (select 1 from pg_trigger where tgname = 'platform_settings_mfa_flag_guard' and not tgisinternal
                    and tgrelid = to_regclass('public.platform_settings') and tgenabled = 'O'))::text,
         case when exists (select 1 from pg_trigger where tgname = 'platform_settings_mfa_flag_guard' and not tgisinternal
                             and tgrelid = to_regclass('public.platform_settings') and tgenabled = 'O') then 'TAMAM' else 'HATA' end
  union all
  select 8, 'API rolleri platform_settings''e satır ekleyemez / silemez; is_super_admin() authenticated''a açık',
         (has_table_privilege('service_role', 'public.platform_settings', 'insert') or has_table_privilege('service_role', 'public.platform_settings', 'delete')
            or has_table_privilege('authenticated', 'public.platform_settings', 'insert') or has_table_privilege('authenticated', 'public.platform_settings', 'delete')
            or has_table_privilege('anon', 'public.platform_settings', 'delete'))::text || ' · '
           || has_function_privilege('authenticated', 'public.is_super_admin()', 'execute')::text,
         case when not (has_table_privilege('service_role', 'public.platform_settings', 'insert') or has_table_privilege('service_role', 'public.platform_settings', 'delete')
                          or has_table_privilege('authenticated', 'public.platform_settings', 'insert') or has_table_privilege('authenticated', 'public.platform_settings', 'delete')
                          or has_table_privilege('anon', 'public.platform_settings', 'delete'))
                and has_function_privilege('authenticated', 'public.is_super_admin()', 'execute') then 'TAMAM' else 'HATA' end
  union all
  select 3, 'is_super_admin(): security definer, boş search_path',
         coalesce((select case when prosecdef then 'security definer' else 'security invoker' end || ' · ' || coalesce(array_to_string(proconfig, ','), 'ayar yok') from f), 'yok'),
         case when exists (select 1 from f where prosecdef and proconfig @> array['search_path=""']) then 'TAMAM' else 'HATA' end
  union all
  select 4, 'is_super_admin() gövde özeti (boşluklar tek, md5)',
         coalesce((select md5(btrim(regexp_replace(prosrc, '\s+', ' ', 'g'))) from f), 'yok'),
         case when (select md5(btrim(regexp_replace(prosrc, '\s+', ' ', 'g'))) from f) = '2baa7297a315c26d2ec7263cb98d1c5b' then 'TAMAM' else 'HATA: gövde bekleneni içermiyor' end
  union all
  select 5, 'platform_admin_mfa_required(): anon kapalı, authenticated açık',
         coalesce((select string_agg(r.rolname::text || '=' || has_function_privilege(r.oid, g.oid, 'execute')::text, ' ' order by r.rolname::text)
                     from g cross join pg_roles r where r.rolname in ('anon', 'authenticated')), 'yok'),
         case when exists (select 1 from g)
                and not exists (select 1 from g cross join pg_roles r where r.rolname = 'anon' and has_function_privilege(r.oid, g.oid, 'execute'))
                and exists (select 1 from g cross join pg_roles r where r.rolname = 'authenticated' and has_function_privilege(r.oid, g.oid, 'execute'))
              then 'TAMAM' else 'HATA' end
  union all
  select 6, 'Süper admin / doğrulanmış MFA faktörü olan süper admin (yalnız sayı)',
         (select count(*) from public.profiles where is_super_admin)::text || ' / '
           || (select count(*) from public.profiles p where p.is_super_admin
                 and exists (select 1 from auth.mfa_factors m where m.user_id = p.id and m.status = 'verified'))::text,
         'BİLGİ: faktörsüz süper admin platform girişinde önce MFA kurar'
  union all
  select 7, 'karay_schema_version() (değişmemeli)',
         case when to_regprocedure('public.karay_schema_version()') is null then 'yok'
              else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         'BİLGİ: 01 çıktısının 3. satırıyla aynı olmalı'
) kontroller
order by sira;
