-- =============================================================================
-- Elle dönem uzatmanın türü (supabase/pending/20270618000001_extension_type.sql, UT) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Beklenen: 1–4 TAMAM; 5–6 BİLGİ (02 çıktısıyla karşılaştırın).
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'platform_extend_subscription_typed(): security definer, boş search_path, gövde özeti' as kontrol,
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.platform_extend_subscription_typed(uuid,timestamptz,text,text)')), 'yok') as deger,
         case when exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.platform_extend_subscription_typed(uuid,timestamptz,text,text)') and p.prosecdef and p.proconfig @> array['search_path=""']
                          and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = '52a429b8732b922096e3ffd8a7e0bcdb')
              then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Yetkiler: türlü fonksiyon yalnız authenticated (içeride aal2 süper yönetici denetimi); türsüz eski fonksiyon oturuma kapalı',
         coalesce(has_function_privilege('authenticated', to_regprocedure('public.platform_extend_subscription_typed(uuid,timestamptz,text,text)'), 'execute')::text, 'yok') || ' / ' || coalesce(has_function_privilege('authenticated', to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)'), 'execute')::text, 'yok'),
         case when to_regprocedure('public.platform_extend_subscription_typed(uuid,timestamptz,text,text)') is not null and to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)') is not null
                and not has_function_privilege('anon', to_regprocedure('public.platform_extend_subscription_typed(uuid,timestamptz,text,text)'), 'execute') and not has_function_privilege('service_role', to_regprocedure('public.platform_extend_subscription_typed(uuid,timestamptz,text,text)'), 'execute')
                and has_function_privilege('authenticated', to_regprocedure('public.platform_extend_subscription_typed(uuid,timestamptz,text,text)'), 'execute')
                and not has_function_privilege('anon', to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)'), 'execute') and not has_function_privilege('service_role', to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)'), 'execute')
                and not has_function_privilege('authenticated', to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)'), 'execute')
                and not exists (select 1 from information_schema.routine_privileges where specific_schema = 'public' and grantee = 'PUBLIC'
                                  and routine_name in ('platform_extend_subscription', 'platform_extend_subscription_typed'))
              then 'TAMAM' else 'HATA' end
  union all
  select 3, 'extension_type sütunu ve doğrulanmış kısıt', (exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'subscription_payment_events' and c.column_name = 'extension_type'))::text || ' / ' || (exists (select 1 from pg_constraint where conrelid = to_regclass('public.subscription_payment_events') and conname = 'subscription_payment_events_extension_type_check'
                          and convalidated and pg_get_constraintdef(oid) like '%bank_transfer%' and pg_get_constraintdef(oid) like '%manual%'))::text,
         case when exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'subscription_payment_events' and c.column_name = 'extension_type') and exists (select 1 from pg_constraint where conrelid = to_regclass('public.subscription_payment_events') and conname = 'subscription_payment_events_extension_type_check'
                          and convalidated and pg_get_constraintdef(oid) like '%bank_transfer%' and pg_get_constraintdef(oid) like '%manual%')
              then 'TAMAM' else 'HATA' end
  union all
  select 4, 'PX gövdesi değişmedi (bu betik DEĞİŞTİRMEZ)', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)')), 'yok'),
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)')) = '98e91ab873ae9f24fc6204b13de4eb2a' then 'TAMAM' else 'HATA' end
  union all
  select 5, 'Ödeme olayı sayısı (toplam / elle uzatma) — 02''nin 2. satırıyla aynı olmalı', (select x.n from xmltable('/table/row' passing query_to_xml('select count(*)::text || '' / '' || count(*) filter (where provider = ''manual'' and provider_event_id like ''manual-ext-%'')::text as n from public.subscription_payment_events', false, false, '') columns n text path 'n') x limit 1), 'BİLGİ: bu betik satır eklemez ve silmez'
  union all
  select 6, 'Satırdaki tür (ücretsiz / havale / türü seçilmemiş) — ilk ikisi en az 02''nin 3. satırı kadar', case when exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'subscription_payment_events' and c.column_name = 'extension_type') then (select x.n from xmltable('/table/row' passing query_to_xml('select count(*) filter (where extension_type = ''free'')::text || '' / '' || count(*) filter (where extension_type = ''bank_transfer'')::text || '' / '' || count(*) filter (where extension_type is null and provider = ''manual'' and provider_event_id like ''manual-ext-%'')::text as n from public.subscription_payment_events', false, false, '') columns n text path 'n') x limit 1) else 'sütun yok' end, 'BİLGİ: türü seçilmemiş eski satır boş kalır'
) kontroller
order by sira;
