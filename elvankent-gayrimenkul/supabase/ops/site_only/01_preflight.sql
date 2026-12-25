-- =============================================================================
-- "Yalnız site ve ilan" kipi (supabase/pending/20270617000001_site_only.sql, SO) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- "durum" sütununda DUR varsa 03 UYGULANMAZ. Çıktı geri dönüş sonrası birebir aynı olmalı.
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
  select 3, 'Gerekli: feature_matrix, customer_management, search_criteria, tasks_today nesneleri; assert_super_admin(), log_security_event(8)',
         (to_regclass('public.org_feature_grants') is not null and to_regclass('public.feature_catalog') is not null
            and to_regclass('public.search_criteria') is not null and to_regclass('public.tasks') is not null and to_regclass('public.customer_tags') is not null
            and to_regprocedure('public.assert_super_admin()') is not null
            and to_regprocedure('public.log_security_event(uuid,text,uuid,text,text,text,jsonb,text)') is not null)::text,
         case when (to_regclass('public.org_feature_grants') is not null and to_regclass('public.feature_catalog') is not null
            and to_regclass('public.search_criteria') is not null and to_regclass('public.tasks') is not null and to_regclass('public.customer_tags') is not null
            and to_regprocedure('public.assert_super_admin()') is not null
            and to_regprocedure('public.log_security_event(uuid,text,uuid,text,text,text,jsonb,text)') is not null)
              then 'TAMAM' else 'DUR: gerekli nesne yok (önce ilgili bekleyen paketler)' end
  union all
  select 4, 'SO uygulanmış mı — platform_set_site_only(uuid, boolean)  [KAYDET]',
         (to_regprocedure('public.platform_set_site_only(uuid,boolean)') is not null)::text,
         case when to_regprocedure('public.platform_set_site_only(uuid,boolean)') is null
              then 'TAMAM (henüz yok; 05 sonrası da yok olmalı)' else 'BİLGİ: zaten var; 03 yeniden kurar (zararsız, veri değişmez)' end
  union all
  select 5, 'Ad çakışması: başka imzalı aynı adlı fonksiyon olmamalı', (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('public_site_only', 'site_only_guard', 'platform_set_site_only')
            and oid is distinct from to_regprocedure('public.public_site_only(uuid)') and oid is distinct from to_regprocedure('public.site_only_guard()')
            and oid is distinct from to_regprocedure('public.platform_set_site_only(uuid,boolean)'))::text,
         case when (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('public_site_only', 'site_only_guard', 'platform_set_site_only')
            and oid is distinct from to_regprocedure('public.public_site_only(uuid)') and oid is distinct from to_regprocedure('public.site_only_guard()')
            and oid is distinct from to_regprocedure('public.platform_set_site_only(uuid,boolean)')) = 0
              then 'TAMAM' else 'DUR: farklı imzalı aynı adlı fonksiyon var — elle incele' end
  union all
  select 6, 'İşaretli ofis sayısı (org.site_only)', case when to_regclass('public.org_feature_grants') is null then 'tablo yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.org_feature_grants where feature_key = ''org.site_only'' and enabled', false, false, '') columns n text path 'n') x limit 1) end,
         'BİLGİ: paket uygulanmamışken 0 olmalı'
) kontroller
order by sira;
