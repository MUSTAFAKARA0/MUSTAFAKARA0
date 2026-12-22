-- =============================================================================
-- Denemede paket değişikliği (supabase/pending/20270614000007_trial_plan_change.sql, TP) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Beklenen: 1–2 TAMAM; 3–4 BİLGİ (02 çıktısıyla aynı olmalı).
-- =============================================================================
with
fn as (select p.prosrc, p.prosecdef, p.proconfig from pg_proc p where p.oid = to_regprocedure('public.platform_change_trial_plan(uuid,text,text,timestamptz)'))
select sira, kontrol, deger, durum from (
  select 1 as sira, 'platform_change_trial_plan(): security definer, boş search_path, gövde özeti' as kontrol,
         coalesce((select case when prosecdef then 'definer' else 'invoker' end || ' · ' || coalesce(array_to_string(proconfig, ','), 'ayar yok') || ' · ' || md5(btrim(regexp_replace(prosrc, '\s+', ' ', 'g'))) from fn), 'yok') as deger,
         case when exists (select 1 from fn where prosecdef and proconfig @> array['search_path=""'] and md5(btrim(regexp_replace(prosrc, '\s+', ' ', 'g'))) = '78e70c8f349d9e9b21e936af0995b2fc')
              then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Yetkiler: anon ve service_role çağıramaz; yalnız authenticated (içeride aal2 süper yönetici denetimi); PUBLIC yok',
         case when not exists (select 1 from fn) then 'yok'
              else has_function_privilege('anon', 'public.platform_change_trial_plan(uuid,text,text,timestamptz)', 'execute')::text || ' · '
                   || has_function_privilege('service_role', 'public.platform_change_trial_plan(uuid,text,text,timestamptz)', 'execute')::text || ' · '
                   || has_function_privilege('authenticated', 'public.platform_change_trial_plan(uuid,text,text,timestamptz)', 'execute')::text end,
         case when exists (select 1 from fn)
    and not has_function_privilege('anon', 'public.platform_change_trial_plan(uuid,text,text,timestamptz)', 'execute')
    and not has_function_privilege('service_role', 'public.platform_change_trial_plan(uuid,text,text,timestamptz)', 'execute')
    and has_function_privilege('authenticated', 'public.platform_change_trial_plan(uuid,text,text,timestamptz)', 'execute')
    and not exists (select 1 from information_schema.routine_privileges where specific_schema = 'public' and routine_name = 'platform_change_trial_plan'
                      and grantee = 'PUBLIC')
              then 'TAMAM' else 'HATA' end
  union all
  select 3, 'Abonelik satırı sayısı (durum: sayı) — 02''nin 3. satırıyla aynı olmalı',
         coalesce((select string_agg(s.status::text || ': ' || s.n::text, ', ' order by s.status::text)
                     from (select status, count(*) as n from public.subscriptions group by status) s), 'yok'),
         'BİLGİ: bu betik veri yazmaz'
  union all
  select 4, 'karay_schema_version() (değişmemeli)', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ: 01 çıktısının 2. satırıyla aynı olmalı'
) kontroller
order by sira;
