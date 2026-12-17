-- =============================================================================
-- Ödeme sağlayıcısı çekirdeği (supabase/pending/20270419000001_payment_provider.sql, P6-1, PP) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Beklenen: 1–9 ve 12 TAMAM; 10–11 BİLGİ (02 çıktısıyla aynı olmalı).
-- =============================================================================
with
flag as (select x.n from xmltable('/table/row' passing query_to_xml('select accept_online_payments::text as n from public.platform_settings where id', false, false, '') columns n text path 'n') x limit 1),
fn as (select p.prosrc, p.prosecdef, p.proconfig from pg_proc p
        where p.oid = to_regprocedure('public.platform_apply_payment_event(text,text,public.payment_event_kind,timestamptz,text,uuid,timestamptz,numeric,public.currency_code,text)')),
guard as (select p.prosrc, p.prosecdef, p.proconfig from pg_proc p where p.oid = to_regprocedure('public.platform_settings_online_payments_guard()'))
select sira, kontrol, deger, durum from (
  select 1 as sira, 'accept_online_payments (çevrimiçi ödeme kilidi; varsayılan kapalı)' as kontrol,
         coalesce((select n from flag), 'sütun/satır yok') as deger,
         case when (select n from flag) = 'false' then 'TAMAM (kapalı: ödeme alınmaz, webhook 404)'
              when (select n from flag) = 'true' then 'BİLGİ: AÇIK — yalnız sahip kararıyla (devir belgesi) açılmış olmalı'
              else 'HATA: sütun yok' end as durum
  union all
  select 2, 'Kilit tetikleyicileri: yalnız aal2 süper yönetici / veritabanı sahibi; INSERT/UPDATE/DELETE + TRUNCATE (definer, boş search_path, gövde özeti)',
         coalesce((select case when prosecdef then 'definer' else 'invoker' end || ' · ' || coalesce(array_to_string(proconfig, ','), 'ayar yok') || ' · ' || md5(btrim(regexp_replace(prosrc, '\s+', ' ', 'g'))) from guard), 'yok')
           || ' · satır ' || exists (select 1 from pg_trigger where tgname = 'platform_settings_online_payments_guard' and not tgisinternal and tgenabled = 'O'
                                       and tgtype & (4 | 8 | 16) = (4 | 8 | 16))::text
           || ' · truncate ' || exists (select 1 from pg_trigger where tgname = 'platform_settings_online_payments_truncate_guard' and not tgisinternal and tgenabled = 'O')::text,
         case when exists (select 1 from guard where prosecdef and proconfig @> array['search_path=""'] and md5(btrim(regexp_replace(prosrc, '\s+', ' ', 'g'))) = '23475efe387902ce15b9af35d5390cd0')
                and exists (select 1 from pg_trigger where tgname = 'platform_settings_online_payments_guard' and not tgisinternal and tgenabled = 'O'
                              and tgtype & (4 | 8 | 16) = (4 | 8 | 16))
                and exists (select 1 from pg_trigger where tgname = 'platform_settings_online_payments_truncate_guard' and not tgisinternal and tgenabled = 'O')
              then 'TAMAM' else 'HATA' end
  union all
  select 3, 'subscriptions: 4 sağlayıcı sütunu, (sağlayıcı, ref) tekil, manual satırda referans yok',
         (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'subscriptions'
            and column_name in ('billing_provider', 'provider_customer_ref', 'provider_subscription_ref', 'billing_period'))::text || ' · '
           || (to_regclass('public.subscriptions_provider_ref_key') is not null)::text || ' · '
           || exists (select 1 from pg_constraint where conname = 'subscriptions_manual_without_refs_check')::text,
         case when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'subscriptions'
                      and column_name in ('billing_provider', 'provider_customer_ref', 'provider_subscription_ref', 'billing_period')) = 4
                and to_regclass('public.subscriptions_provider_ref_key') is not null
                and exists (select 1 from pg_constraint where conname = 'subscriptions_manual_without_refs_check')
              then 'TAMAM' else 'HATA' end
  union all
  select 4, 'subscription_payment_events: kind / occurred_at / payload_sha256, tür-durum tutarlılığı, eski tekillik kuralı korunur',
         (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'subscription_payment_events'
            and column_name in ('kind', 'occurred_at', 'payload_sha256'))::text || ' · '
           || exists (select 1 from pg_constraint where conname = 'subscription_payment_events_kind_status_check')::text || ' · '
           || exists (select 1 from pg_constraint where conname = 'subscription_payment_events_provider_event_key')::text,
         case when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'subscription_payment_events'
                      and column_name in ('kind', 'occurred_at', 'payload_sha256')) = 3
                and exists (select 1 from pg_constraint where conname = 'subscription_payment_events_kind_status_check')
                and exists (select 1 from pg_constraint where conname = 'subscription_payment_events_provider_event_key')
              then 'TAMAM' else 'HATA' end
  union all
  select 5, 'org_billing_profiles: RLS açık, tek politika (billing.manage / aal2 süper yönetici), anon yetkisiz, kurum kimliği değiştirilemez',
         coalesce((select c.relrowsecurity::text from pg_class c where c.oid = to_regclass('public.org_billing_profiles')), 'yok') || ' · '
           || (select count(*) from pg_policy where polrelid = to_regclass('public.org_billing_profiles'))::text || ' · '
           || case when to_regclass('public.org_billing_profiles') is null then 'yok'
                   else has_table_privilege('anon', 'public.org_billing_profiles', 'select')::text || ' · '
                        || has_column_privilege('authenticated', 'public.org_billing_profiles', 'organization_id', 'update')::text end,
         case when coalesce((select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.org_billing_profiles')), false)
                and (select count(*) from pg_policy where polrelid = to_regclass('public.org_billing_profiles')) = 1
                and exists (select 1 from pg_policy where polrelid = to_regclass('public.org_billing_profiles')
                              and pg_get_expr(polqual, polrelid) = '((( SELECT is_super_admin() AS is_super_admin) AND (( SELECT session_aal() AS session_aal) = ''aal2''::text)) OR (organization_id IN ( SELECT user_org_ids(''billing.manage''::text) AS user_org_ids)))'
                              and pg_get_expr(polwithcheck, polrelid) = '((( SELECT is_super_admin() AS is_super_admin) AND (( SELECT session_aal() AS session_aal) = ''aal2''::text)) OR (organization_id IN ( SELECT user_org_ids(''billing.manage''::text) AS user_org_ids)))')
                and not has_table_privilege('anon', 'public.org_billing_profiles', 'select')
                and not has_table_privilege('anon', 'public.org_billing_profiles', 'insert')
                and not has_column_privilege('authenticated', 'public.org_billing_profiles', 'organization_id', 'update')
                and not has_column_privilege('authenticated', 'public.org_billing_profiles', 'updated_by', 'update')
              then 'TAMAM' else 'HATA' end
  union all
  select 6, 'plan_provider_refs: RLS açık, yalnız aal2 süper yönetici politikası, anon yetkisiz',
         coalesce((select c.relrowsecurity::text from pg_class c where c.oid = to_regclass('public.plan_provider_refs')), 'yok') || ' · '
           || (select count(*) from pg_policy where polrelid = to_regclass('public.plan_provider_refs'))::text,
         case when coalesce((select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.plan_provider_refs')), false)
                and (select count(*) from pg_policy where polrelid = to_regclass('public.plan_provider_refs')) = 1
                and exists (select 1 from pg_policy where polrelid = to_regclass('public.plan_provider_refs')
                              and pg_get_expr(polqual, polrelid) = '(( SELECT is_super_admin() AS is_super_admin) AND (( SELECT session_aal() AS session_aal) = ''aal2''::text))'
                              and pg_get_expr(polwithcheck, polrelid) = '(( SELECT is_super_admin() AS is_super_admin) AND (( SELECT session_aal() AS session_aal) = ''aal2''::text))')
                and not has_table_privilege('anon', 'public.plan_provider_refs', 'select')
              then 'TAMAM' else 'HATA' end
  union all
  select 12, 'payment_unmatched_events: RLS açık, yalnız aal2 süper yönetici okur, istemci yazamaz, (sağlayıcı, olay) tekil',
         coalesce((select c.relrowsecurity::text from pg_class c where c.oid = to_regclass('public.payment_unmatched_events')), 'yok') || ' · '
           || (select count(*) from pg_policy where polrelid = to_regclass('public.payment_unmatched_events'))::text || ' · '
           || exists (select 1 from pg_constraint where conname = 'payment_unmatched_events_provider_event_key')::text,
         case when coalesce((select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.payment_unmatched_events')), false)
                and (select count(*) from pg_policy where polrelid = to_regclass('public.payment_unmatched_events')) = 1
                and exists (select 1 from pg_policy where polrelid = to_regclass('public.payment_unmatched_events') and polcmd = 'r'
                              and pg_get_expr(polqual, polrelid) = '(( SELECT is_super_admin() AS is_super_admin) AND (( SELECT session_aal() AS session_aal) = ''aal2''::text))')
                and not has_table_privilege('anon', 'public.payment_unmatched_events', 'select')
                and not has_table_privilege('authenticated', 'public.payment_unmatched_events', 'insert')
                and not has_table_privilege('authenticated', 'public.payment_unmatched_events', 'update')
                and exists (select 1 from pg_constraint where conname = 'payment_unmatched_events_provider_event_key')
              then 'TAMAM' else 'HATA' end
  union all
  select 7, 'platform_apply_payment_event(): security definer, boş search_path, gövde özeti',
         coalesce((select case when prosecdef then 'definer' else 'invoker' end || ' · ' || coalesce(array_to_string(proconfig, ','), 'ayar yok') || ' · ' || md5(btrim(regexp_replace(prosrc, '\s+', ' ', 'g'))) from fn), 'yok'),
         case when exists (select 1 from fn where prosecdef and proconfig @> array['search_path=""'] and md5(btrim(regexp_replace(prosrc, '\s+', ' ', 'g'))) = '12150da0406bdfc43cae7cd1455cc10f')
              then 'TAMAM' else 'HATA' end
  union all
  select 8, 'Yetkiler: olay uygulama anon''a kapalı (içeride yalnız service_role / aal2 süper yönetici); iç tetikleyici fonksiyonları istemciye kapalı',
         case when to_regprocedure('public.platform_apply_payment_event(text,text,public.payment_event_kind,timestamptz,text,uuid,timestamptz,numeric,public.currency_code,text)') is null then 'yok'
              else has_function_privilege('anon', 'public.platform_apply_payment_event(text,text,public.payment_event_kind,timestamptz,text,uuid,timestamptz,numeric,public.currency_code,text)', 'execute')::text || ' · '
                   || has_function_privilege('authenticated', 'public.platform_settings_online_payments_guard()', 'execute')::text || ' · '
                   || has_function_privilege('authenticated', 'public.org_billing_profiles_audit()', 'execute')::text end,
         case when to_regprocedure('public.platform_apply_payment_event(text,text,public.payment_event_kind,timestamptz,text,uuid,timestamptz,numeric,public.currency_code,text)') is not null
                and not has_function_privilege('anon', 'public.platform_apply_payment_event(text,text,public.payment_event_kind,timestamptz,text,uuid,timestamptz,numeric,public.currency_code,text)', 'execute')
                and not has_function_privilege('authenticated', 'public.platform_settings_online_payments_guard()', 'execute')
                and not has_function_privilege('authenticated', 'public.org_billing_profiles_audit()', 'execute')
              then 'TAMAM' else 'HATA' end
  union all
  select 9, 'L fonksiyonları yerinde (bu betik DEĞİŞTİRMEZ): platform_record_payment_event, platform_set_org_plan',
         (to_regprocedure('public.platform_record_payment_event(uuid,text,text,public.payment_event_status,timestamptz,numeric,public.currency_code)') is not null)::text || ' · '
           || exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_set_org_plan')::text,
         case when to_regprocedure('public.platform_record_payment_event(uuid,text,text,public.payment_event_status,timestamptz,numeric,public.currency_code)') is not null
                and exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_set_org_plan')
              then 'TAMAM' else 'HATA' end
  union all
  select 10, 'Abonelik satırı sayısı (durum: sayı) / ödeme olayı sayısı — 02 ile aynı olmalı',
         coalesce((select string_agg(s.status::text || ': ' || s.n::text, ', ' order by s.status::text)
                     from (select status, count(*) as n from public.subscriptions group by status) s), 'yok') || ' / '
           || coalesce((select x.n from xmltable('/table/row' passing query_to_xml('select count(*)::text as n from public.subscription_payment_events', false, false, '') columns n text path 'n') x limit 1), 'tablo yok'),
         'BİLGİ: 02''deki 4. ve 5. satırla karşılaştırın (bu betik veri yazmaz)'
  union all
  select 11, 'karay_schema_version() (değişmemeli)',
         case when to_regprocedure('public.karay_schema_version()') is null then 'yok'
              else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         'BİLGİ: 01 çıktısının 3. satırıyla aynı olmalı'
) kontroller
order by sira;
