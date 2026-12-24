-- =============================================================================
-- Panel dili (supabase/pending/20270617000002_panel_locale.sql, PD) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f 01_preflight.sql
-- Çıktının TAMAMINI saklayın. "durum" sütununda DUR varsa 03 UYGULANMAZ. Kişi bilgisi yazmaz.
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
  select 3, 'Ön koşul: profiles tablosu, satır güvenliği, kendi satırını güncelleme politikası', coalesce((select string_agg(polname, ', ' order by polname) from pg_policy where polrelid = to_regclass('public.profiles')), 'yok'),
         case when exists (select 1 from pg_class c where c.oid = to_regclass('public.profiles') and c.relrowsecurity)
               and exists (select 1 from pg_policy p where p.polrelid = to_regclass('public.profiles') and p.polname = 'profiles_update_self' and p.polcmd = 'w')
              then 'TAMAM' else 'DUR: profiles beklenen durumda değil; önce incelenir' end
  union all
  select 4, 'panel_locale sütunu', case when (select a.attnum from pg_attribute a where a.attrelid = to_regclass('public.profiles') and a.attname = 'panel_locale' and not a.attisdropped) is null then 'yok' else 'var' end,
         case when (select a.attnum from pg_attribute a where a.attrelid = to_regclass('public.profiles') and a.attname = 'panel_locale' and not a.attisdropped) is null then 'TAMAM (henüz yok; 05 sonrası da yok olmalı)'
              when exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.profiles') and a.attname = 'panel_locale' and not a.attisdropped and a.atttypid = 'text'::regtype and not a.attnotnull) and exists (select 1 from pg_constraint c where c.conrelid = to_regclass('public.profiles') and c.conname = 'profiles_panel_locale' and c.convalidated) then 'BİLGİ: zaten uygulanmış; 03 zararsız'
              else 'DUR: aynı adlı beklenmeyen sütun var; önce incelenir' end
  union all
  select 5, 'Oturum kullanıcısının güncelleyebildiği sütunlar  [KAYDET]', coalesce((select string_agg(a.attname, ', ' order by a.attname) from pg_attribute a where a.attrelid = to_regclass('public.profiles') and a.attnum > 0 and not a.attisdropped and has_column_privilege('authenticated', a.attrelid, a.attnum, 'update')), 'yok'), 'BİLGİ: 03 yalnız panel_locale ekler'
  union all
  select 6, 'Profil sayısı', (select count(*)::text from public.profiles), 'BİLGİ: değişmez'
  union all
  select 7, '1 dakikadan uzun açık işlem',
         (select count(*)::text from pg_stat_activity where backend_type = 'client backend' and xact_start < now() - interval '1 minute' and pid <> pg_backend_pid()),
         case when (select count(*) from pg_stat_activity where backend_type = 'client backend' and xact_start < now() - interval '1 minute' and pid <> pg_backend_pid()) = 0
              then 'TAMAM' else 'DUR: uzun işlem sütun ekleme kilidini (55P03) bekletir; bitmesini bekleyin' end
) kontroller
order by sira;
