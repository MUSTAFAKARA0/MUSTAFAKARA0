-- =============================================================================
-- "Yalnız site ve ilan" kipi (supabase/pending/20270617000001_site_only.sql, SO) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Beklenen: 1–4 TAMAM; 5–6 BİLGİ.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Üç fonksiyon: security definer, boş search_path, gövde özeti' as kontrol,
         (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('public_site_only', 'site_only_guard', 'platform_set_site_only'))::text as deger,
         case when exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.public_site_only(uuid)')
              and p.prosecdef and p.proconfig @> array['search_path=""']
              and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = '0241c0151d29ea2d2780cf61fc19ea8e')
    and exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.site_only_guard()')
              and p.prosecdef and p.proconfig @> array['search_path=""']
              and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = '425620343890af3aedff30badaac7ebc')
    and exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.platform_set_site_only(uuid,boolean)')
              and p.prosecdef and p.proconfig @> array['search_path=""']
              and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = '3e3eeb186a4d29f691005c69b8ba0fe2')
              then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Yetkiler: işareti herkes okur; açma ve kapama yalnız authenticated (içeride süper yönetici denetimi); tetikleyici fonksiyonu kapalı; PUBLIC yok',
         'ayrıntı 03 içindeki denetimle aynı',
         case when to_regprocedure('public.platform_set_site_only(uuid,boolean)') is null then 'HATA'
              when has_function_privilege('anon', to_regprocedure('public.public_site_only(uuid)'), 'execute')
    and has_function_privilege('authenticated', to_regprocedure('public.public_site_only(uuid)'), 'execute')
    and not has_function_privilege('anon', to_regprocedure('public.platform_set_site_only(uuid,boolean)'), 'execute')
    and not has_function_privilege('service_role', to_regprocedure('public.platform_set_site_only(uuid,boolean)'), 'execute')
    and has_function_privilege('authenticated', to_regprocedure('public.platform_set_site_only(uuid,boolean)'), 'execute')
    and not has_function_privilege('anon', to_regprocedure('public.site_only_guard()'), 'execute')
    and not has_function_privilege('authenticated', to_regprocedure('public.site_only_guard()'), 'execute')
    and not exists (select 1 from information_schema.routine_privileges where specific_schema = 'public'
                      and routine_name in ('public_site_only', 'site_only_guard', 'platform_set_site_only') and grantee = 'PUBLIC')
              then 'TAMAM' else 'HATA' end
  union all
  select 3, 'aa0_site_only_guard etkin tetikleyici sayısı', (select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid
            where not t.tgisinternal and t.tgenabled = 'O' and t.tgname = 'aa0_site_only_guard' and c.relnamespace = 'public'::regnamespace
              and c.relname in ('customers', 'leads', 'appointments', 'collections', 'search_criteria', 'tasks', 'customer_tags', 'property_locations', 'property_events')
              and t.tgfoid = to_regprocedure('public.site_only_guard()'))::text,
         case when (select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid
            where not t.tgisinternal and t.tgenabled = 'O' and t.tgname = 'aa0_site_only_guard' and c.relnamespace = 'public'::regnamespace
              and c.relname in ('customers', 'leads', 'appointments', 'collections', 'search_criteria', 'tasks', 'customer_tags', 'property_locations', 'property_events')
              and t.tgfoid = to_regprocedure('public.site_only_guard()')) = 9
              then 'TAMAM' else 'HATA' end
  union all
  select 4, 'Katalog satırı (org.site_only)', case when to_regclass('public.feature_catalog') is null then 'tablo yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.feature_catalog where key = ''org.site_only''', false, false, '') columns n text path 'n') x limit 1) end,
         case when case when to_regclass('public.feature_catalog') is null then 'tablo yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.feature_catalog where key = ''org.site_only''', false, false, '') columns n text path 'n') x limit 1) end = '1' then 'TAMAM' else 'HATA' end
  union all
  select 5, 'İşaretli ofis sayısı', case when to_regclass('public.org_feature_grants') is null then 'tablo yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.org_feature_grants where feature_key = ''org.site_only'' and enabled', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ: 02''nin 3. satırıyla aynı olmalı; bu betik ofis işaretlemez'
  union all
  select 6, 'karay_schema_version() (değişmemeli)', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ: 01 çıktısının 2. satırıyla aynı olmalı'
) kontroller
order by sira;
