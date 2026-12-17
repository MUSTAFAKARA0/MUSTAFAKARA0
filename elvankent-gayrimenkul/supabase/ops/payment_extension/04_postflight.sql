-- =============================================================================
-- Elle dönem uzatma (supabase/pending/20270426000001_payment_manual_extension.sql, P6-2, PX) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Beklenen: 1–4 TAMAM; 5–6 BİLGİ (02 çıktısıyla aynı olmalı).
-- =============================================================================
with
fn as (select p.prosrc, p.prosecdef, p.proconfig from pg_proc p
        where p.oid = to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)'))
select sira, kontrol, deger, durum from (
  select 1 as sira, 'platform_extend_subscription(): security definer, boş search_path, gövde özeti' as kontrol,
         coalesce((select case when prosecdef then 'definer' else 'invoker' end || ' · ' || coalesce(array_to_string(proconfig, ','), 'ayar yok') || ' · ' || md5(btrim(regexp_replace(prosrc, '\s+', ' ', 'g'))) from fn), 'yok') as deger,
         case when exists (select 1 from fn where prosecdef and proconfig @> array['search_path=""'] and md5(btrim(regexp_replace(prosrc, '\s+', ' ', 'g'))) = 'b51a6396af3f1f2b4b7d14fb4a8fd029')
              then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Yetkiler: anon ve service_role çağıramaz; yalnız authenticated (içeride aal2 süper yönetici denetimi); PUBLIC yok',
         case when not exists (select 1 from fn) then 'yok'
              else has_function_privilege('anon', 'public.platform_extend_subscription(uuid,timestamptz,text)', 'execute')::text || ' · '
                   || has_function_privilege('service_role', 'public.platform_extend_subscription(uuid,timestamptz,text)', 'execute')::text || ' · '
                   || has_function_privilege('authenticated', 'public.platform_extend_subscription(uuid,timestamptz,text)', 'execute')::text end,
         case when exists (select 1 from fn)
                and not has_function_privilege('anon', 'public.platform_extend_subscription(uuid,timestamptz,text)', 'execute')
                and not has_function_privilege('service_role', 'public.platform_extend_subscription(uuid,timestamptz,text)', 'execute')
                and has_function_privilege('authenticated', 'public.platform_extend_subscription(uuid,timestamptz,text)', 'execute')
                and not exists (select 1 from information_schema.routine_privileges where specific_schema = 'public' and routine_name = 'platform_extend_subscription'
                                  and grantee = 'PUBLIC')
              then 'TAMAM' else 'HATA' end
  union all
  select 3, 'Gövde: aal2 süper yönetici denetimi, sunucu olay kimliği, PP üzerinden uygulama, not denetime yazılmaz',
         coalesce((select (prosrc like '%public.session_aal()) = ''aal2''%')::text || ' · ' || (prosrc like '%''manual-ext-'' || gen_random_uuid()%')::text
                          || ' · ' || (prosrc like '%public.platform_apply_payment_event(''manual''%')::text from fn), 'yok'),
         case when exists (select 1 from fn where prosrc like '%public.session_aal()) = ''aal2''%' and prosrc like '%''manual-ext-'' || gen_random_uuid()%'
                             and prosrc like '%public.platform_apply_payment_event(''manual''%')
              then 'TAMAM' else 'HATA' end
  union all
  select 4, 'PP olay uygulama gövdesi değişmedi (bu betik DEĞİŞTİRMEZ)',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p
                    where p.oid = to_regprocedure('public.platform_apply_payment_event(text,text,public.payment_event_kind,timestamptz,text,uuid,timestamptz,numeric,public.currency_code,text)')), 'yok'),
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p
                     where p.oid = to_regprocedure('public.platform_apply_payment_event(text,text,public.payment_event_kind,timestamptz,text,uuid,timestamptz,numeric,public.currency_code,text)'))
                   = '8542f27a0a027f16f3a0a854c20cc8fb'
              then 'TAMAM' else 'HATA' end
  union all
  select 5, 'Abonelik satırı sayısı (durum: sayı) / ödeme olayı sayısı — 02 ile aynı olmalı',
         coalesce((select string_agg(s.status::text || ': ' || s.n::text, ', ' order by s.status::text)
                     from (select status, count(*) as n from public.subscriptions group by status) s), 'yok') || ' / '
           || coalesce((select x.n from xmltable('/table/row' passing query_to_xml('select count(*)::text as n from public.subscription_payment_events', false, false, '') columns n text path 'n') x limit 1), 'tablo yok'),
         'BİLGİ: 02''deki 4. ve 5. satırla karşılaştırın (bu betik veri yazmaz)'
  union all
  select 6, 'karay_schema_version() (değişmemeli)',
         case when to_regprocedure('public.karay_schema_version()') is null then 'yok'
              else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         'BİLGİ: 01 çıktısının 3. satırıyla aynı olmalı'
) kontroller
order by sira;
