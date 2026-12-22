-- =============================================================================
-- Sosyal bağlantı şeması: yalnız http(s) (supabase/pending/20270614000001_social_url_scheme.sql, SU) — M-01 — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Çıktının TAMAMINI saklayın. "durum" sütununda DUR varsa 03 UYGULANMAZ. Kişi verisi ve bağlantı içeriği yazdırılmaz:
-- 5. satır yalnız kurala uymayan mevcut değeri olan ofis SAYISIDIR (canlıya geçişten önceki salt okunur kontrol).
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)' else 'İşaret yok (canlı ya da işaretsiz kopya)' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu?' as durum
  union all
  select 2, 'Şema sürümü — karay_schema_version()  [KAYDET]', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         case when (to_regprocedure('public.karay_schema_version()') is not null and (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) >= '20261018000001') then 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' else 'DUR: şema sürümü en az 20261018000001 olmalı' end
  union all
  select 3, 'Ön koşul: organization_settings ve altı sosyal bağlantı sütunu', ((select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'organization_settings' and column_name in ('instagram_url', 'facebook_url', 'x_url', 'youtube_url', 'linkedin_url', 'tiktok_url')) = 6)::text,
         case when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'organization_settings' and column_name in ('instagram_url', 'facebook_url', 'x_url', 'youtube_url', 'linkedin_url', 'tiktok_url')) = 6 then 'TAMAM' else 'DUR: organization_settings ya da sosyal bağlantı sütunları bulunamadı' end
  union all
  select 4, 'SU uygulanmış mı — organization_settings_social_url_guard  [KAYDET]', (to_regprocedure('public.organization_settings_social_url_guard()') is not null)::text,
         case when to_regprocedure('public.organization_settings_social_url_guard()') is null then 'TAMAM (henüz yok; 05 sonrası da yok olmalı)' else 'BİLGİ: zaten var; 03 zararsız' end
  union all
  select 5, 'Kurala uymayan sosyal bağlantısı olan ofis sayısı (yalnız sayı)  [KAYDET]', (select count(*) from public.organization_settings s where exists (select 1 from (values (s.instagram_url), (s.facebook_url), (s.x_url), (s.youtube_url), (s.linkedin_url), (s.tiktok_url)) v(u) where u is not null and u <> '' and u !~* '^https?://[^/?#[:space:][:cntrl:]<>"''`\\]+[^[:space:][:cntrl:]<>"''`\\]*$'))::text,
         'BİLGİ: 03 bu değerleri DEĞİŞTİRMEZ; yeni kod bunları bağlantı olarak göstermez. 0 değilse ofisle düzeltme planlanır'
  union all
  select 6, '1 dakikadan uzun açık işlem',
         (select count(*)::text from pg_stat_activity where backend_type = 'client backend' and xact_start < now() - interval '1 minute' and pid <> pg_backend_pid()),
         case when (select count(*) from pg_stat_activity where backend_type = 'client backend' and xact_start < now() - interval '1 minute' and pid <> pg_backend_pid()) = 0
              then 'TAMAM' else 'DUR: uzun işlem tablo kilidini (55P03) bekletir; bitmesini bekleyin' end
) kontroller
order by sira;
