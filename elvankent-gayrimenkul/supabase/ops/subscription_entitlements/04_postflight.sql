-- =============================================================================
-- Abonelik ve paket hakları (supabase/pending/20261207000001_subscription_entitlements.sql, P1-C, L) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
with f as (select p.oid, p.prosrc, p.prosecdef, p.proconfig from pg_proc p where p.oid = to_regprocedure('public.org_entitlement_core(uuid)')),
     flag as (select x.n from xmltable('/table/row' passing query_to_xml('select enforce_subscription_policy::text as n from public.platform_settings where id', false, false, '') columns n text path 'n') x limit 1)
select sira, kontrol, deger, durum from (
  select 1 as sira, 'enforce_subscription_policy (politika bayrağı)' as kontrol,
         coalesce((select n from flag), 'sütun/satır yok') as deger,
         case when (select n from flag) = 'false' then 'TAMAM (kapalı: davranış değişmedi; açma README 4. adım)'
              when (select n from flag) = 'true' then 'BİLGİ: açık (politika uygulanıyor)'
              else 'HATA: sütun yok' end as durum
  union all
  select 2, 'Yazma koruması tetikleyicileri (8 tablo, etkin)', (select count(*) from pg_trigger t where t.tgname = 'aa0_entitlement_guard' and not t.tgisinternal and t.tgenabled = 'O' and t.tgrelid in (select c.oid from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('properties', 'organization_members', 'media_assets', 'leads', 'customers', 'appointments', 'collections', 'collection_items')))::text,
         case when (select count(*) from pg_trigger t where t.tgname = 'aa0_entitlement_guard' and not t.tgisinternal and t.tgenabled = 'O' and t.tgrelid in (select c.oid from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('properties', 'organization_members', 'media_assets', 'leads', 'customers', 'appointments', 'collections', 'collection_items'))) = 8 then 'TAMAM' else 'HATA' end
  union all
  select 3, 'org_entitlement_core(): security definer, boş search_path, gövde özeti',
         coalesce((select case when prosecdef then 'definer' else 'invoker' end || ' · ' || coalesce(array_to_string(proconfig, ','), 'ayar yok') || ' · ' || md5(btrim(regexp_replace(prosrc, '\s+', ' ', 'g'))) from f), 'yok'),
         case when exists (select 1 from f where prosecdef and proconfig @> array['search_path=""'] and md5(btrim(regexp_replace(prosrc, '\s+', ' ', 'g'))) = 'b3092f25b45c52964ff800ed2913ba1a') then 'TAMAM' else 'HATA' end
  union all
  select 4, 'active_org_ids() gövde özeti (askıdaki kurum herkese açık okumadan düşer)', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.active_org_ids()')), 'yok'),
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.active_org_ids()')) = 'fdc36fe7bd0aafe8409cce21d6cff54b' then 'TAMAM' else 'HATA' end
  union all
  select 5, 'Yetkiler: iç fonksiyon kapalı; aşama yalnız oturumlu; site durumu herkese açık; ödeme kaydı anon''a kapalı',
         has_function_privilege('authenticated', 'public.org_entitlement_core(uuid)', 'execute')::text || ' · '
           || has_function_privilege('anon', 'public.org_entitlement(uuid)', 'execute')::text || ' · '
           || has_function_privilege('anon', 'public.public_site_state(uuid)', 'execute')::text || ' · '
           || has_function_privilege('anon', 'public.platform_record_payment_event(uuid,text,text,public.payment_event_status,timestamptz,numeric,public.currency_code)', 'execute')::text,
         case when not has_function_privilege('authenticated', 'public.org_entitlement_core(uuid)', 'execute')
                and not has_function_privilege('anon', 'public.org_entitlement(uuid)', 'execute')
                and has_function_privilege('anon', 'public.public_site_state(uuid)', 'execute')
                and not has_function_privilege('anon', 'public.platform_record_payment_event(uuid,text,text,public.payment_event_status,timestamptz,numeric,public.currency_code)', 'execute')
              then 'TAMAM' else 'HATA' end
  union all
  select 6, 'Ödeme olayları: RLS açık, (sağlayıcı, olay) tekil',
         coalesce((select c.relrowsecurity::text from pg_class c where c.oid = to_regclass('public.subscription_payment_events')), 'yok') || ' · '
           || (exists (select 1 from pg_constraint where conname = 'subscription_payment_events_provider_event_key'))::text,
         case when (select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.subscription_payment_events'))
                and exists (select 1 from pg_constraint where conname = 'subscription_payment_events_provider_event_key') then 'TAMAM' else 'HATA' end
  union all
  select 8, 'get_public_collection(): askıdaki ofisin seçkisi açılmaz (gövde özeti); gün ayarları tutarlı',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.get_public_collection(text)')), 'yok') || ' · ' || (exists (select 1 from pg_constraint where conname = 'platform_settings_entitlement_days_check'))::text,
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.get_public_collection(text)')) = '5a99b3913ccee77109d7bdeea7275dcb' and exists (select 1 from pg_constraint where conname = 'platform_settings_entitlement_days_check')
              then 'TAMAM (not: tenant_hardening/04 4. satırı L sonrası bu yeni gövdeyi görür; fark beklenir)' else 'HATA' end
  union all
  select 7, 'karay_schema_version() (değişmemeli)',
         case when to_regprocedure('public.karay_schema_version()') is null then 'yok'
              else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         'BİLGİ: 01 çıktısının 3. satırıyla aynı olmalı'
) kontroller
order by sira;
