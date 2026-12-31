-- =============================================================================
-- Konsolda "gerçek ofis" işareti (supabase/pending/20270627000001_real_office_console.sql, GO) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- "durum" sütununda DUR varsa 03 UYGULANMAZ. Çıktı geri dönüş sonrası birebir aynı olmalı.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Şema sürümü — karay_schema_version()  [KAYDET]' as kontrol, case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end as deger,
         case when case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end between '20261018000001' and '99999999999999'
              then 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' else 'DUR: şema sürümü en az 20261018000001 olmalı' end as durum
  union all
  select 2, 'Gerekli: feature_matrix ve platform_admin_mfa nesneleri; log_security_event(8)', (to_regclass('public.org_feature_grants') is not null
            and to_regprocedure('public.assert_super_admin()') is not null and to_regprocedure('public.session_aal()') is not null
            and to_regprocedure('public.platform_admin_mfa_required()') is not null
            and to_regprocedure('public.log_security_event(uuid,text,uuid,text,text,text,jsonb,text)') is not null)::text,
         case when (to_regclass('public.org_feature_grants') is not null
            and to_regprocedure('public.assert_super_admin()') is not null and to_regprocedure('public.session_aal()') is not null
            and to_regprocedure('public.platform_admin_mfa_required()') is not null
            and to_regprocedure('public.log_security_event(uuid,text,uuid,text,text,text,jsonb,text)') is not null)
              then 'TAMAM' else 'DUR: önce feature_matrix ve platform_admin_mfa runbook''ları' end
  union all
  select 3, 'Katalog satırı (org.demo)', case when to_regclass('public.feature_catalog') is null then '0' else (select x.n from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.feature_catalog where key = ''org.demo''', false, false, '') columns n text path 'n') x limit 1) end,
         case when case when to_regclass('public.feature_catalog') is null then '0' else (select x.n from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.feature_catalog where key = ''org.demo''', false, false, '') columns n text path 'n') x limit 1) end = '1' then 'TAMAM' else 'DUR: önce feature_matrix runbook''u' end
  union all
  select 4, 'GO uygulanmış mı — platform_set_real_office(uuid, text, boolean)  [KAYDET]', (to_regprocedure('public.platform_set_real_office(uuid,text,boolean)') is not null)::text,
         case when to_regprocedure('public.platform_set_real_office(uuid,text,boolean)') is null then 'TAMAM (henüz yok; 05 sonrası da yok olmalı)' else 'BİLGİ: zaten var; 03 yeniden kurar (zararsız, veri değişmez)' end
  union all
  select 5, 'Ad çakışması: başka imzalı aynı adlı fonksiyon olmamalı', (exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'platform_set_real_office'
                   and p.oid is distinct from to_regprocedure('public.platform_set_real_office(uuid,text,boolean)')))::text,
         case when exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'platform_set_real_office'
                   and p.oid is distinct from to_regprocedure('public.platform_set_real_office(uuid,text,boolean)')) then 'DUR: farklı imzalı aynı adlı fonksiyon var — elle incele' else 'TAMAM' end
  union all
  select 6, 'Gerçek ofis işareti sayısı', case when to_regclass('public.org_feature_grants') is null then 'tablo yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.org_feature_grants where feature_key = ''org.demo'' and not enabled', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ: bu paket değiştirmez'
) kontroller
order by sira;
