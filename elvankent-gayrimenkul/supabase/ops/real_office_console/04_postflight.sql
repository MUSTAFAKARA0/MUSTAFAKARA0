-- =============================================================================
-- Konsolda "gerçek ofis" işareti (supabase/pending/20270627000001_real_office_console.sql, GO) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Beklenen: 1–2 TAMAM; 3–5 BİLGİ.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Fonksiyon: security definer, boş search_path, gövde özeti' as kontrol, (to_regprocedure('public.platform_set_real_office(uuid,text,boolean)') is not null)::text as deger,
         case when exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.platform_set_real_office(uuid,text,boolean)')
              and p.prosecdef and p.proconfig @> array['search_path=""']
              and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = '2af869e039044e11b84298742e389d27') then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Yetki: yalnız authenticated (içeride süper yönetici ve aal2 denetimi); PUBLIC, anon, service_role yok', ((case when to_regprocedure('public.platform_set_real_office(uuid,text,boolean)') is null then false else
              has_function_privilege('authenticated', to_regprocedure('public.platform_set_real_office(uuid,text,boolean)'), 'execute')
              and not has_function_privilege('anon', to_regprocedure('public.platform_set_real_office(uuid,text,boolean)'), 'execute')
              and not has_function_privilege('service_role', to_regprocedure('public.platform_set_real_office(uuid,text,boolean)'), 'execute')
              and not exists (select 1 from information_schema.routine_privileges where specific_schema = 'public'
                                and routine_name = 'platform_set_real_office' and grantee = 'PUBLIC') end))::text,
         case when (case when to_regprocedure('public.platform_set_real_office(uuid,text,boolean)') is null then false else
              has_function_privilege('authenticated', to_regprocedure('public.platform_set_real_office(uuid,text,boolean)'), 'execute')
              and not has_function_privilege('anon', to_regprocedure('public.platform_set_real_office(uuid,text,boolean)'), 'execute')
              and not has_function_privilege('service_role', to_regprocedure('public.platform_set_real_office(uuid,text,boolean)'), 'execute')
              and not exists (select 1 from information_schema.routine_privileges where specific_schema = 'public'
                                and routine_name = 'platform_set_real_office' and grantee = 'PUBLIC') end) then 'TAMAM' else 'HATA' end
  union all
  select 3, 'Gerçek ofis işareti sayısı', case when to_regclass('public.org_feature_grants') is null then 'tablo yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.org_feature_grants where feature_key = ''org.demo'' and not enabled', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ: 02''nin 3. satırıyla aynı olmalı'
  union all
  select 4, 'Kurgusal ofis işareti sayısı', case when to_regclass('public.org_feature_grants') is null then 'tablo yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.org_feature_grants where feature_key = ''org.demo'' and enabled', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ: 02''nin 4. satırıyla aynı olmalı'
  union all
  select 5, 'karay_schema_version() (değişmemeli)', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ: 01 çıktısının 1. satırıyla aynı olmalı'
) kontroller
order by sira;
