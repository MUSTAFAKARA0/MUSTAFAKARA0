-- =============================================================================
-- Ödeme sağlayıcısı çekirdeği (supabase/pending/20270531000001_payment_provider.sql, P6-1, PP) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Sayılar ve bayrak değerleri 02'dedir (01 çıktısı geri dönüş sonrası birebir aynı olmalı).
-- =============================================================================
with
v as (
  select case when to_regprocedure('public.karay_schema_version()') is null then null
              else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1)
         end as surum
)
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)'
              else 'demo işareti yok' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu? Vercel''deki NEXT_PUBLIC_SUPABASE_URL ile panelden karşılaştırın' as durum
  union all
  select 2, 'Sunucu / rol', current_database() || ' · PostgreSQL ' || current_setting('server_version') || ' · rol ' || current_user, 'BİLGİ'
  union all
  select 3, 'Şema sürümü — karay_schema_version()  [KAYDET]', coalesce((select surum from v), 'fonksiyon yok'),
         case when (select surum from v) is null then 'DUR: fonksiyon yok — önceki migration''lar eksik (PRODUCTION_MIGRATION.md)'
              when (select surum from v) < '20261018000001' then 'DUR: şema eski — önce 20261018000001''e kadar migration''lar'
              when (select surum from v) = '20261018000001' then 'TAMAM (beklenen sürüm; bu betik sürümü DEĞİŞTİRMEZ)'
              else 'BİLGİ: şema daha yeni; bu betik sürümü değiştirmez' end
  union all
  select 4, 'Gerekli: subscriptions, plans, platform_settings, log_security_event(8), write_audit(6), user_org_ids(text), is_super_admin(), currency_code',
         (to_regclass('public.subscriptions') is not null and to_regclass('public.plans') is not null and to_regclass('public.platform_settings') is not null
            and to_regprocedure('public.log_security_event(uuid,text,uuid,text,text,text,jsonb,text)') is not null
            and to_regprocedure('public.write_audit(uuid,text,text,text,text,jsonb)') is not null
            and to_regprocedure('public.user_org_ids(text)') is not null and to_regprocedure('public.is_super_admin()') is not null
            and to_regtype('public.currency_code') is not null)::text,
         case when to_regclass('public.subscriptions') is not null and to_regclass('public.plans') is not null and to_regclass('public.platform_settings') is not null
                and to_regprocedure('public.log_security_event(uuid,text,uuid,text,text,text,jsonb,text)') is not null
                and to_regprocedure('public.write_audit(uuid,text,text,text,text,jsonb)') is not null
                and to_regprocedure('public.user_org_ids(text)') is not null and to_regprocedure('public.is_super_admin()') is not null
                and to_regtype('public.currency_code') is not null
              then 'TAMAM' else 'DUR: gerekli nesne yok' end
  union all
  select 5, 'Ön koşul: L (subscription_entitlements) — subscription_payment_events ve payment_event_status',
         (to_regclass('public.subscription_payment_events') is not null and to_regtype('public.payment_event_status') is not null)::text,
         case when to_regclass('public.subscription_payment_events') is not null and to_regtype('public.payment_event_status') is not null
              then 'TAMAM' else 'DUR: önce subscription_entitlements runbook''u (L)' end
  union all
  select 6, 'PP uygulanmış mı — org_billing_profiles / accept_online_payments  [KAYDET]',
         (to_regclass('public.org_billing_profiles') is not null)::text || ' / '
           || exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings' and column_name = 'accept_online_payments')::text,
         case when to_regclass('public.org_billing_profiles') is not null then 'BİLGİ: zaten var; 03 yeniden kurar (zararsız, veri değişmez)'
              else 'TAMAM (henüz yok; 05 sonrası da yok olmalı)' end
  union all
  select 7, 'Ad çakışması: payment_event_kind türü / plan_provider_refs / payment_unmatched_events (PP dışında oluşturulmuş olmamalı)',
         (to_regtype('public.payment_event_kind') is not null)::text || ' / ' || (to_regclass('public.plan_provider_refs') is not null)::text
           || ' / ' || (to_regclass('public.payment_unmatched_events') is not null)::text,
         case when (to_regtype('public.payment_event_kind') is not null or to_regclass('public.plan_provider_refs') is not null
                    or to_regclass('public.payment_unmatched_events') is not null)
                   and to_regclass('public.org_billing_profiles') is null
              then 'DUR: PP uygulanmamışken aynı adlı nesne var — elle incele'
              else 'TAMAM' end
  union all
  select 8, 'Ön koşul: ST (subscription_term) — platform_set_org_plan(…, p_renewal_at) aal2 + ödeme kilidi; ödeme olayı okuma kuralı aal2 süper yönetici + billing.manage',
         (to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status,timestamp with time zone)') is not null and coalesce((select p.prosrc like '%public.session_aal()%' and p.prosrc like '%payment:%' from pg_proc p where p.oid = to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status,timestamp with time zone)')), false) and coalesce((select pg_get_expr(pol.polqual, pol.polrelid) from pg_policy pol where pol.polname = 'subscription_payment_events_read' and pol.polrelid = to_regclass('public.subscription_payment_events') and pol.polcmd = 'r' and pol.polpermissive and pol.polroles = array[to_regrole('authenticated')]::oid[]), 'yok') = '((( SELECT is_super_admin() AS is_super_admin) AND (( SELECT session_aal() AS session_aal) = ''aal2''::text)) OR (organization_id IN ( SELECT user_org_ids(''billing.manage''::text) AS user_org_ids)))')::text,
         case when (to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status,timestamp with time zone)') is not null and coalesce((select p.prosrc like '%public.session_aal()%' and p.prosrc like '%payment:%' from pg_proc p where p.oid = to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status,timestamp with time zone)')), false) and coalesce((select pg_get_expr(pol.polqual, pol.polrelid) from pg_policy pol where pol.polname = 'subscription_payment_events_read' and pol.polrelid = to_regclass('public.subscription_payment_events') and pol.polcmd = 'r' and pol.polpermissive and pol.polroles = array[to_regrole('authenticated')]::oid[]), 'yok') = '((( SELECT is_super_admin() AS is_super_admin) AND (( SELECT session_aal() AS session_aal) = ''aal2''::text)) OR (organization_id IN ( SELECT user_org_ids(''billing.manage''::text) AS user_org_ids)))') then 'TAMAM'
              else 'DUR: önce subscription_term runbook''u (ST); PP genişletilmiş ödeme olaylarını bu okuma kuralına bırakır' end
) kontroller
order by sira;
