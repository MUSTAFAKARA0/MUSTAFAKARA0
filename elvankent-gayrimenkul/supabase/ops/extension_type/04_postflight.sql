-- =============================================================================
-- Elle dönem uzatmanın türü ve ödeme bilgisi (supabase/pending/20270618000001_extension_type.sql, UT) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Beklenen: 1–6 TAMAM; 7–9 BİLGİ (02 çıktısıyla karşılaştırın).
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Yedi fonksiyon: security definer yalnız dördünde, boş search_path, gövde özetleri (değer: uzatma fonksiyonunun özeti)' as kontrol,
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.platform_extend_subscription_typed(uuid,timestamptz,text,numeric,date,text,text)')), 'yok') as deger,
         case when (select count(*) from (values ('platform_extend_subscription_typed(uuid,timestamptz,text,numeric,date,text,text)', true, '064f240196210ee0488568bf6dd9cef6'), ('platform_correct_extension(uuid,integer,text,numeric,date,text,text)', true, 'e94f82059104dc618183144a10bf5ef5'), ('extension_payments(uuid)', true, '392f8a33b99113b1046f5b65f14a7272'), ('platform_extension_history(uuid)', true, '04fd41b126fe674d16ac365b42b0fc3e'), ('extension_payment_check(text,numeric,date,text)', false, 'f3b88565fbef89e64d19908b0e52775e'), ('extension_text_problem(text)', false, '9be6920011ded51b872a2f3d857bd35c'), ('subscription_extension_guard()', false, 'f758d43532c4f6e2afca5ec3c48b8243')) f (imza, tanimlayan, ozet)
                           join pg_proc p on p.oid = to_regprocedure('public.' || f.imza)
                          where p.prosecdef = f.tanimlayan and p.proconfig @> array['search_path=""'] and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = f.ozet) = 7
              then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Yetkiler: dört fonksiyon yalnız authenticated (içeride denetim), üçü iç; türsüz eski fonksiyon oturuma kapalı; düzeltme tablosu istemciye salt okunur, yalnız aal2 süper yönetici',
         coalesce(has_function_privilege('authenticated', to_regprocedure('public.platform_extend_subscription_typed(uuid,timestamptz,text,numeric,date,text,text)'), 'execute')::text, 'yok') || ' / ' || coalesce(has_function_privilege('authenticated', to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)'), 'execute')::text, 'yok'),
         case when to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)') is not null and (select count(*) from (values ('platform_extend_subscription_typed(uuid,timestamptz,text,numeric,date,text,text)', true), ('platform_correct_extension(uuid,integer,text,numeric,date,text,text)', true), ('extension_payments(uuid)', true), ('platform_extension_history(uuid)', true), ('extension_payment_check(text,numeric,date,text)', false), ('extension_text_problem(text)', false), ('subscription_extension_guard()', false)) f (imza, acik)
                 where to_regprocedure('public.' || f.imza) is not null and has_function_privilege('authenticated', to_regprocedure('public.' || f.imza), 'execute') = f.acik
                   and not has_function_privilege('anon', to_regprocedure('public.' || f.imza), 'execute') and not has_function_privilege('service_role', to_regprocedure('public.' || f.imza), 'execute')) = 7
                and not has_function_privilege('anon', to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)'), 'execute') and not has_function_privilege('service_role', to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)'), 'execute')
                and not has_function_privilege('authenticated', to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)'), 'execute')
                and not exists (select 1 from information_schema.routine_privileges where specific_schema = 'public' and grantee = 'PUBLIC'
                                  and routine_name in ('platform_extend_subscription', 'platform_extend_subscription_typed', 'platform_correct_extension', 'extension_payments', 'platform_extension_history', 'extension_payment_check', 'extension_text_problem', 'subscription_extension_guard'))
                and (select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.subscription_extension_corrections'))
                and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'subscription_extension_corrections') = 1
                and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'subscription_extension_corrections' and cmd = 'SELECT' and qual like '%is_super_admin%' and qual like '%aal2%')
                and not exists (select 1 from information_schema.role_table_grants where table_schema = 'public' and table_name = 'subscription_extension_corrections'
                                  and (grantee in ('anon', 'PUBLIC') or (grantee in ('authenticated', 'service_role') and privilege_type <> 'SELECT')))
              then 'TAMAM' else 'HATA' end
  union all
  select 3, 'Sütun ve doğrulanmış iki kısıt / değişmezlik tetikleyicileri', (exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'subscription_payment_events' and c.column_name = 'extension_type') and (select count(*) from pg_constraint where convalidated and pg_get_constraintdef(oid) like '%bank_transfer%' and pg_get_constraintdef(oid) like '%1000000%'
                          and ((conrelid = to_regclass('public.subscription_payment_events') and conname = 'subscription_payment_events_extension_type_check')
                            or (conrelid = to_regclass('public.subscription_extension_corrections') and conname = 'subscription_extension_corrections_values_check'))) = 2)::text || ' / ' || ((select count(*) from pg_trigger where tgname = 'subscription_extension_guard' and tgenabled = 'O' and tgfoid = to_regprocedure('public.subscription_extension_guard()')
                          and tgrelid in (to_regclass('public.subscription_payment_events'), to_regclass('public.subscription_extension_corrections'))) = 2)::text,
         case when exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'subscription_payment_events' and c.column_name = 'extension_type') and (select count(*) from pg_constraint where convalidated and pg_get_constraintdef(oid) like '%bank_transfer%' and pg_get_constraintdef(oid) like '%1000000%'
                          and ((conrelid = to_regclass('public.subscription_payment_events') and conname = 'subscription_payment_events_extension_type_check')
                            or (conrelid = to_regclass('public.subscription_extension_corrections') and conname = 'subscription_extension_corrections_values_check'))) = 2 and (select count(*) from pg_trigger where tgname = 'subscription_extension_guard' and tgenabled = 'O' and tgfoid = to_regprocedure('public.subscription_extension_guard()')
                          and tgrelid in (to_regclass('public.subscription_payment_events'), to_regclass('public.subscription_extension_corrections'))) = 2
              then 'TAMAM' else 'HATA' end
  union all
  select 4, 'PX gövdesi değişmedi (bu betik DEĞİŞTİRMEZ)', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)')), 'yok'),
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)')) = '98e91ab873ae9f24fc6204b13de4eb2a' then 'TAMAM' else 'HATA' end
  union all
  select 5, 'Ödeme olayı okuma kuralı duruyor', (select count(*) from pg_policies where schemaname = 'public' and tablename = 'subscription_payment_events' and policyname = 'subscription_payment_events_read')::text,
         case when exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'subscription_payment_events' and policyname = 'subscription_payment_events_read') then 'TAMAM' else 'HATA' end
  union all
  select 6, 'Ofise kapalı kayıtlar: türü yazılı ödeme satırı ve iki işlem kaydı için sınırlayıcı okuma kuralları', ((select count(*) from pg_policies where schemaname = 'public' and permissive = 'RESTRICTIVE' and cmd = 'SELECT' and roles = '{authenticated}' and qual like '%is_super_admin%' and qual like '%aal2%'
                          and ((tablename = 'subscription_payment_events' and policyname = 'subscription_payment_events_typed_platform_only' and qual like '%extension_type IS NULL%')
                            or (tablename = 'audit_logs' and policyname = 'audit_extension_platform_only' and qual like '%subscription.extension_type%' and qual like '%subscription.extension_corrected%'))) = 2)::text,
         case when (select count(*) from pg_policies where schemaname = 'public' and permissive = 'RESTRICTIVE' and cmd = 'SELECT' and roles = '{authenticated}' and qual like '%is_super_admin%' and qual like '%aal2%'
                          and ((tablename = 'subscription_payment_events' and policyname = 'subscription_payment_events_typed_platform_only' and qual like '%extension_type IS NULL%')
                            or (tablename = 'audit_logs' and policyname = 'audit_extension_platform_only' and qual like '%subscription.extension_type%' and qual like '%subscription.extension_corrected%'))) = 2 then 'TAMAM' else 'HATA' end
  union all
  select 7, 'Ödeme olayı sayısı (toplam / elle uzatma) — 02''nin 2. satırıyla aynı olmalı', (select x.n from xmltable('/table/row' passing query_to_xml('select count(*)::text || '' / '' || count(*) filter (where provider = ''manual'' and provider_event_id like ''manual-ext-%'')::text as n from public.subscription_payment_events', false, false, '') columns n text path 'n') x limit 1), 'BİLGİ: bu betik satır eklemez ve silmez'
  union all
  select 8, 'Satırdaki tür (ücretsiz / havale / türü seçilmemiş) — 02''nin 3. satırı', case when exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'subscription_payment_events' and c.column_name = 'extension_type') then (select x.n from xmltable('/table/row' passing query_to_xml('select count(*) filter (where extension_type = ''free'')::text || '' / '' || count(*) filter (where extension_type = ''bank_transfer'')::text || '' / '' || count(*) filter (where extension_type is null and provider = ''manual'' and provider_event_id like ''manual-ext-%'')::text as n from public.subscription_payment_events', false, false, '') columns n text path 'n') x limit 1) else 'sütun yok' end, 'BİLGİ: türü seçilmemiş eski satır boş kalır'
  union all
  select 9, 'Düzeltme sayısı — 02''nin 4. satırı', case when to_regclass('public.subscription_extension_corrections') is not null then (select x.n from xmltable('/table/row' passing query_to_xml('select count(*)::text as n from public.subscription_extension_corrections', false, false, '') columns n text path 'n') x limit 1) else 'tablo yok' end, 'BİLGİ'
) kontroller
order by sira;
