-- =============================================================================
-- İlanın videosu ve sanal turu (supabase/pending/20270624000001_listing_embeds.sql) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Yalnız sayı yazar. "durum" sütununda DUR varsa 03 UYGULANMAZ. Çıktı geri dönüş sonrası aynı olmalı.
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
  select 3, 'Ön koşul: ilan tablosu', (to_regclass('public.properties') is not null)::text,
         case when to_regclass('public.properties') is not null then 'TAMAM' else 'DUR: önceki migration''lar eksik' end
  union all
  select 4, 'Paket uygulanmış mı — yeni sütun sayısı (2 = uygulanmış)  [KAYDET]', (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('video_ref', 'tour_ref'))::text,
         case when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('video_ref', 'tour_ref')) = 0 then 'TAMAM (henüz yok; 05 sonrası da 0 olmalı)'
              when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('video_ref', 'tour_ref')) = 2 and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('video_ref', 'tour_ref') and data_type = 'text' and is_nullable = 'YES') = 2 and (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.properties') and c.contype = 'c' and c.convalidated and c.conname in ('properties_video_ref_check', 'properties_tour_ref_check')) = 2 then 'BİLGİ: zaten var; 03 zararsız'
              else 'DUR: sütunlar eksik ya da kısıtsız — elle incele' end
  union all
  select 5, '1 dakikadan uzun açık işlem', (select count(*) from pg_stat_activity where backend_type = 'client backend' and xact_start < now() - interval '1 minute' and pid <> pg_backend_pid())::text,
         case when (select count(*) from pg_stat_activity where backend_type = 'client backend' and xact_start < now() - interval '1 minute' and pid <> pg_backend_pid()) = 0 then 'TAMAM' else 'DUR: uzun işlem tablo kilidini bekletir; bitmesini bekleyin' end
) kontroller
order by sira;
