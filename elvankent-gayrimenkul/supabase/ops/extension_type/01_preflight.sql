-- =============================================================================
-- Elle dönem uzatmanın türü (supabase/pending/20270618000001_extension_type.sql, UT) — 1/5 ÖN KONTROL (KAPI)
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
  select 3, 'Ön koşul: PX (payment_extension) incelenen gövdeyle kurulu; is_super_admin, session_aal, write_audit, audit_logs, ödeme olayları',
         (to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)') is not null and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)')) = '98e91ab873ae9f24fc6204b13de4eb2a'
            and to_regprocedure('public.is_super_admin()') is not null and to_regprocedure('public.session_aal()') is not null
            and to_regprocedure('public.write_audit(uuid,text,text,text,text,jsonb)') is not null and to_regclass('public.audit_logs') is not null
            and to_regclass('public.subscription_payment_events') is not null)::text,
         case when (to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)') is not null and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)')) = '98e91ab873ae9f24fc6204b13de4eb2a'
            and to_regprocedure('public.is_super_admin()') is not null and to_regprocedure('public.session_aal()') is not null
            and to_regprocedure('public.write_audit(uuid,text,text,text,text,jsonb)') is not null and to_regclass('public.audit_logs') is not null
            and to_regclass('public.subscription_payment_events') is not null)
              then 'TAMAM' else 'DUR: önce payment_extension (PX) runbook''u ya da gövdesi beklenen değil' end
  union all
  select 4, 'UT uygulanmış mı — platform_extend_subscription_typed ve extension_type sütunu  [KAYDET]',
         (to_regprocedure('public.platform_extend_subscription_typed(uuid,timestamptz,text,text)') is not null)::text || ' / ' || (exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'subscription_payment_events' and c.column_name = 'extension_type'))::text,
         case when to_regprocedure('public.platform_extend_subscription_typed(uuid,timestamptz,text,text)') is null and not exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'subscription_payment_events' and c.column_name = 'extension_type')
              then 'TAMAM (henüz yok; 05 sonrası da yok olmalı)' else 'BİLGİ: zaten var; 03 yeniden kurar (zararsız)' end
  union all
  select 5, 'Ad çakışması: başka imzalı platform_extend_subscription_typed olmamalı', (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_extend_subscription_typed' and oid is distinct from to_regprocedure('public.platform_extend_subscription_typed(uuid,timestamptz,text,text)'))::text,
         case when (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_extend_subscription_typed' and oid is distinct from to_regprocedure('public.platform_extend_subscription_typed(uuid,timestamptz,text,text)')) = 0 then 'TAMAM' else 'DUR: farklı imzalı aynı adlı fonksiyon var — elle incele' end
) kontroller
order by sira;
