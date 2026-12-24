-- =============================================================================
-- Bildirim ayarı işlem kaydı düzeltmesi (supabase/pending/20270616000002_notification_audit_fix.sql, BN) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Çıktının TAMAMINI saklayın. "durum" sütununda DUR varsa 03 UYGULANMAZ. Kişi verisi yazdırılmaz.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)' else 'İşaret yok (canlı ya da işaretsiz kopya)' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu?' as durum
  union all
  select 2, 'Şema sürümü — karay_schema_version()  [KAYDET]', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         case when case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end >= '20261018000001' and to_regprocedure('public.karay_schema_version()') is not null then 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' else 'DUR: şema sürümü en az 20261018000001 olmalı' end
  union all
  select 3, 'audit_notification_settings() gövde özeti  [KAYDET]', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.audit_notification_settings()')), 'yok'),
         case coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.audit_notification_settings()')), 'yok') when '164a7c1307cb34403e7e1a693b8c123d' then 'TAMAM: düzeltilecek sürüm' when 'bdf2cad181af77026e54555d3fcc6848' then 'BİLGİ: zaten uygulanmış; 03 zararsız' else 'DUR: gövde incelenen sürüm değil' end
  union all
  select 4, 'Fonksiyonun sahibi, çalışma kipi, arama yolu ve yetkisi  [KAYDET]', coalesce((select concat_ws(' · ', 'sahip ' || pg_get_userbyid(p.proowner), case when p.prosecdef then 'definer' else 'invoker' end, coalesce(array_to_string(p.proconfig, ','), 'ayar yok'), coalesce(p.proacl::text, 'varsayılan yetki')) from pg_proc p where p.oid = to_regprocedure('public.audit_notification_settings()')), 'yok'),
         case when exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.audit_notification_settings()') and p.prosecdef and p.proconfig = array['search_path=""']) then 'TAMAM' else 'DUR: security definer ya da boş search_path değil' end
  union all
  select 5, 'Tetikleyici: tek, açık, satır başına, ekleme ve güncelleme sonrası', (select count(*) from pg_trigger t where t.tgrelid = to_regclass('public.organization_notification_settings') and not t.tgisinternal and t.tgname = 'audit_notification_settings' and t.tgenabled = 'O' and t.tgfoid = to_regprocedure('public.audit_notification_settings()') and t.tgtype = 21)::text,
         case when (select count(*) from pg_trigger t where t.tgrelid = to_regclass('public.organization_notification_settings') and not t.tgisinternal and t.tgname = 'audit_notification_settings' and t.tgenabled = 'O' and t.tgfoid = to_regprocedure('public.audit_notification_settings()') and t.tgtype = 21) = 1 then 'TAMAM' else 'DUR: audit_notification_settings tetikleyicisi beklenen biçimde değil' end
  union all
  select 6, 'write_audit(uuid, text, text, text, text, jsonb)', coalesce(to_regprocedure('public.write_audit(uuid, text, text, text, text, jsonb)')::text, 'yok'),
         case when to_regprocedure('public.write_audit(uuid, text, text, text, text, jsonb)') is not null then 'TAMAM' else 'DUR: işlem kaydı fonksiyonu yok' end
) kontrol
order by sira;
