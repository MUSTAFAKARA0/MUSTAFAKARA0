-- =============================================================================
-- İlana isteğe bağlı bilgiler ve satılan / kiralanan ilanın siteden kalkması (supabase/pending/20270620000001_listing_fields.sql, IA) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- 6. ve 7. satır, 03 uygulanınca siteden HEMEN kalkacak satılmış / kiralanmış ilanları sayar (ilan ya da ofis adı yazmaz).
-- Çıktı geri dönüş sonrası aynı olmalı (6–7. satır, arada ilan satılırsa ya da gün geçerse değişebilir).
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
  select 3, 'Ön koşul: ilanın herkese açık okuma kuralı (properties_public_read), status_changed_at ve yardımcı fonksiyonlar beklenen hâlde',
         ((exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'properties' and policyname = 'properties_public_read' and cmd = 'SELECT' and permissive = 'PERMISSIVE' and qual like '%deleted_at IS NULL%' and qual like '%active_org_ids()%')
            and to_regprocedure('public.write_audit(uuid,text,text,text,text,jsonb)') is not null and to_regprocedure('public.has_org_permission(uuid,text)') is not null
            and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name = 'status_changed_at')))::text,
         case when (exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'properties' and policyname = 'properties_public_read' and cmd = 'SELECT' and permissive = 'PERMISSIVE' and qual like '%deleted_at IS NULL%' and qual like '%active_org_ids()%')
            and to_regprocedure('public.write_audit(uuid,text,text,text,text,jsonb)') is not null and to_regprocedure('public.has_org_permission(uuid,text)') is not null
            and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name = 'status_changed_at'))
              then 'TAMAM' else 'DUR: properties_public_read kuralı ya da yardımcı fonksiyonlar beklenen değil — elle incele' end
  union all
  select 4, 'IA uygulanmış mı — properties tablosundaki yeni sütun sayısı (10 = uygulanmış)  [KAYDET]', (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('closed_on', 'energy_class', 'occupancy_permit', 'has_encumbrance', 'toilet_count', 'share_status', 'share_numerator', 'share_denominator', 'crop_info', 'transit_distance_m'))::text,
         case when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('closed_on', 'energy_class', 'occupancy_permit', 'has_encumbrance', 'toilet_count', 'share_status', 'share_numerator', 'share_denominator', 'crop_info', 'transit_distance_m')) = 0 then 'TAMAM (henüz yok; 05 sonrası da 0 olmalı)' when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('closed_on', 'energy_class', 'occupancy_permit', 'has_encumbrance', 'toilet_count', 'share_status', 'share_numerator', 'share_denominator', 'crop_info', 'transit_distance_m')) = 10 then 'BİLGİ: zaten var; 03 yeniden kurar (zararsız)'
              else 'DUR: sütunların bir kısmı var — elle incele' end
  union all
  select 5, 'Ad çakışması: bu paketin fonksiyon adları başka imzayla olmamalı', (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and ((proname = 'listing_closed_visible' and oid is distinct from to_regprocedure('public.listing_closed_visible(date,timestamp with time zone)')) or (proname = 'properties_closed_on' and oid is distinct from to_regprocedure('public.properties_closed_on()')) or (proname = 'properties_closed_on_audit' and oid is distinct from to_regprocedure('public.properties_closed_on_audit()'))))::text,
         case when (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and ((proname = 'listing_closed_visible' and oid is distinct from to_regprocedure('public.listing_closed_visible(date,timestamp with time zone)')) or (proname = 'properties_closed_on' and oid is distinct from to_regprocedure('public.properties_closed_on()')) or (proname = 'properties_closed_on_audit' and oid is distinct from to_regprocedure('public.properties_closed_on_audit()')))) = 0 then 'TAMAM' else 'DUR: farklı imzalı aynı adlı fonksiyon var — elle incele' end
  union all
  select 6, 'Satılmış / kiralanmış ilan: toplam / 3 günü dolmuş / durum tarihi bilinmeyen  [KAYDET]', (select x.n from xmltable('/table/row' passing query_to_xml('select count(*)::text || '' / '' || count(*) filter (where (status_changed_at at time zone ''Europe/Istanbul'')::date + 3 < (now() at time zone ''Europe/Istanbul'')::date)::text || '' / '' || count(*) filter (where status_changed_at is null)::text as n from public.properties where status in (''sold'', ''rented'') and deleted_at is null', false, false, '') columns n text path 'n') x limit 1),
         'BİLGİ: ikinci ve üçüncü sayının toplamı, 03 uygulanınca siteden hemen kalkar; panelde kalır, tarihi düzeltilebilir'
  union all
  select 7, 'Bu ilanların bulunduğu ofis sayısı', (select x.n from xmltable('/table/row' passing query_to_xml('select count(distinct organization_id)::text as n from public.properties where status in (''sold'', ''rented'') and deleted_at is null and coalesce((status_changed_at at time zone ''Europe/Istanbul'')::date + 3 < (now() at time zone ''Europe/Istanbul'')::date, true)', false, false, '') columns n text path 'n') x limit 1), 'BİLGİ'
) kontroller
order by sira;
