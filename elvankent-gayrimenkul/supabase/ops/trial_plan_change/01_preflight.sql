-- =============================================================================
-- Denemede paket değişikliği (supabase/pending/20270614000007_trial_plan_change.sql, TP) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Çıktı geri dönüş sonrası birebir aynı olmalı (sayı yazmaz; sayılar 02'dedir).
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)' else 'demo işareti yok' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu? Vercel''deki NEXT_PUBLIC_SUPABASE_URL ile panelden karşılaştırın' as durum
  union all
  select 2, 'Şema sürümü — karay_schema_version()  [KAYDET]', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         case when case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end between '20261018000001' and '99999999999999'
              then 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' else 'DUR: şema sürümü en az 20261018000001 olmalı' end
  union all
  select 3, 'Gerekli: is_super_admin(), session_aal(), log_security_event(8), plans, subscriptions, tek güncel abonelik dizini',
         (to_regprocedure('public.is_super_admin()') is not null and to_regprocedure('public.session_aal()') is not null
            and to_regprocedure('public.log_security_event(uuid,text,uuid,text,text,text,jsonb,text)') is not null
            and to_regclass('public.plans') is not null and to_regclass('public.subscriptions') is not null
            and to_regclass('public.subscriptions_one_current_idx') is not null)::text,
         case when to_regprocedure('public.is_super_admin()') is not null and to_regprocedure('public.session_aal()') is not null
            and to_regprocedure('public.log_security_event(uuid,text,uuid,text,text,text,jsonb,text)') is not null
            and to_regclass('public.plans') is not null and to_regclass('public.subscriptions') is not null
            and to_regclass('public.subscriptions_one_current_idx') is not null
              then 'TAMAM' else 'DUR: gerekli nesne yok (önceki migration''lar eksik)' end
  union all
  select 4, 'TP uygulanmış mı — platform_change_trial_plan(uuid, text, text, timestamptz)  [KAYDET]',
         (to_regprocedure('public.platform_change_trial_plan(uuid,text,text,timestamptz)') is not null)::text,
         case when to_regprocedure('public.platform_change_trial_plan(uuid,text,text,timestamptz)') is null
              then 'TAMAM (henüz yok; 05 sonrası da yok olmalı)' else 'BİLGİ: zaten var; 03 yeniden kurar (zararsız, veri değişmez)' end
  union all
  select 5, 'Ad çakışması: başka imzalı platform_change_trial_plan olmamalı', (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_change_trial_plan'
            and oid is distinct from to_regprocedure('public.platform_change_trial_plan(uuid,text,text,timestamptz)'))::text,
         case when (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_change_trial_plan'
            and oid is distinct from to_regprocedure('public.platform_change_trial_plan(uuid,text,text,timestamptz)')) = 0
              then 'TAMAM' else 'DUR: farklı imzalı aynı adlı fonksiyon var — elle incele' end
) kontroller
order by sira;
