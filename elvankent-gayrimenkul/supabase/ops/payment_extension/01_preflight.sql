-- =============================================================================
-- Elle dönem uzatma (supabase/pending/20270426000001_payment_manual_extension.sql, P6-2, PX) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Çıktı geri dönüş sonrası birebir aynı olmalı (sayı yazmaz; sayılar 02'dedir).
-- =============================================================================
with
v as (
  select case when to_regprocedure('public.karay_schema_version()') is null then null
              else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1)
         end as surum
),
apply as (select p.prosrc from pg_proc p
           where p.oid = to_regprocedure('public.platform_apply_payment_event(text,text,public.payment_event_kind,timestamptz,text,uuid,timestamptz,numeric,public.currency_code,text)'))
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
  select 4, 'Gerekli: is_super_admin(), session_aal(), write_audit(6), platform_org_notes, organizations, subscriptions',
         (to_regprocedure('public.is_super_admin()') is not null and to_regprocedure('public.session_aal()') is not null
            and to_regprocedure('public.write_audit(uuid,text,text,text,text,jsonb)') is not null
            and to_regclass('public.platform_org_notes') is not null and to_regclass('public.organizations') is not null
            and to_regclass('public.subscriptions') is not null)::text,
         case when to_regprocedure('public.is_super_admin()') is not null and to_regprocedure('public.session_aal()') is not null
                and to_regprocedure('public.write_audit(uuid,text,text,text,text,jsonb)') is not null
                and to_regclass('public.platform_org_notes') is not null and to_regclass('public.organizations') is not null
                and to_regclass('public.subscriptions') is not null
              then 'TAMAM' else 'DUR: gerekli nesne yok' end
  union all
  select 5, 'Ön koşul: PP (payment_provider) — platform_apply_payment_event(10) ve payment_event_kind',
         (exists (select 1 from apply) and to_regtype('public.payment_event_kind') is not null)::text,
         case when exists (select 1 from apply) and to_regtype('public.payment_event_kind') is not null
              then 'TAMAM' else 'DUR: önce payment_provider (PP) runbook''u' end
  union all
  select 6, 'PP olay uygulama gövdesi incelenen sürümle aynı (md5)',
         coalesce((select md5(btrim(regexp_replace(prosrc, '\s+', ' ', 'g'))) from apply), 'yok'),
         case when (select md5(btrim(regexp_replace(prosrc, '\s+', ' ', 'g'))) from apply) = '8542f27a0a027f16f3a0a854c20cc8fb'
              then 'TAMAM' else 'DUR: platform_apply_payment_event gövdesi beklenen değil — PP sürümünü doğrulayın' end
  union all
  select 7, 'PX uygulanmış mı — platform_extend_subscription(uuid, timestamptz, text)  [KAYDET]',
         (to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)') is not null)::text,
         case when to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)') is not null
              then 'BİLGİ: zaten var; 03 yeniden kurar (zararsız, veri değişmez)'
              else 'TAMAM (henüz yok; 05 sonrası da yok olmalı)' end
  union all
  select 8, 'Ad çakışması: başka imzalı platform_extend_subscription olmamalı',
         (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_extend_subscription'
            and oid is distinct from to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)'))::text,
         case when exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_extend_subscription'
                             and oid is distinct from to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)'))
              then 'DUR: farklı imzalı aynı adlı fonksiyon var — elle incele' else 'TAMAM' end
) kontroller
order by sira;
