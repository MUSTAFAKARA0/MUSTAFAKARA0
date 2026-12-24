-- =============================================================================
-- Ofis içeriğinin İngilizcesi (supabase/pending/20270617000001_content_translations.sql, CT) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f 01_preflight.sql
-- Çıktının TAMAMINI saklayın. "durum" sütununda DUR varsa 03 UYGULANMAZ. Yalnız sayı yazar; içerik ve kişi bilgisi yazmaz.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)' else 'demo işareti yok' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu?' as durum
  union all
  select 2, 'Şema sürümü — karay_schema_version()  [KAYDET]', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         case when case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end between '20261018000001' and '99999999999999'
              then 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' else 'DUR: şema sürümü en az 20261018000001 olmalı' end
  union all
  select 3, 'Ön koşul: içerik tabloları ve user_org_ids(text)', (to_regclass('public.properties') is not null and to_regclass('public.posts') is not null and to_regclass('public.pages') is not null and to_regclass('public.region_pages') is not null and to_regprocedure('public.user_org_ids(text)') is not null)::text,
         case when to_regclass('public.properties') is not null and to_regclass('public.posts') is not null and to_regclass('public.pages') is not null and to_regclass('public.region_pages') is not null and to_regprocedure('public.user_org_ids(text)') is not null then 'TAMAM' else 'DUR: önceki migration eksik' end
  union all
  select 4, 'content_translations tablosu / tetikleyici fonksiyonunun özeti  [KAYDET]',
         (to_regclass('public.content_translations') is not null)::text || ' / ' || coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.content_translations_before_write()')), 'yok'),
         case when to_regclass('public.content_translations') is null and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.content_translations_before_write()')), 'yok') = 'yok' then 'TAMAM (henüz yok; 05 sonrası da yok olmalı)'
              when to_regclass('public.content_translations') is not null and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.content_translations_before_write()')), 'yok') = 'ead87ee372c25a626170d203a33ca9de' then 'BİLGİ: zaten uygulanmış; 03 zararsız'
              else 'DUR: aynı adlı beklenmeyen nesne var; önce incelenir' end
  union all
  select 5, 'İlan / yazı / kurumsal sayfa / bölge sayısı', (select count(*) from public.properties)::text || ' / ' || (select count(*) from public.posts)::text || ' / ' || (select count(*) from public.pages)::text || ' / ' || (select count(*) from public.region_pages)::text, 'BİLGİ: değişmez'
  union all
  select 6, '1 dakikadan uzun açık işlem',
         (select count(*)::text from pg_stat_activity where backend_type = 'client backend' and xact_start < now() - interval '1 minute' and pid <> pg_backend_pid()),
         case when (select count(*) from pg_stat_activity where backend_type = 'client backend' and xact_start < now() - interval '1 minute' and pid <> pg_backend_pid()) = 0
              then 'TAMAM' else 'DUR: uzun işlem yabancı anahtar kilidini (55P03) bekletir; bitmesini bekleyin' end
) kontroller
order by sira;
