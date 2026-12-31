-- =============================================================================
-- Aidat ve depozitonun para birimi (supabase/pending/20270623000001_fee_currency.sql) — 1/5 ÖN KONTROL (KAPI)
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
  select 3, 'Ön koşul: ilanda fiyat para birimi, aidat ve depozito sütunları ve currency_code türü',
         (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('dues', 'deposit', 'currency'))::text || ' / ' || (to_regtype('public.currency_code') is not null)::text,
         case when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('dues', 'deposit', 'currency')) = 3 and to_regtype('public.currency_code') is not null then 'TAMAM' else 'DUR: önceki migration''lar eksik' end
  union all
  select 4, 'Paket uygulanmış mı — yeni sütun sayısı (2 = uygulanmış)  [KAYDET]', (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('dues_currency', 'deposit_currency'))::text,
         case when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('dues_currency', 'deposit_currency')) = 0 then 'TAMAM (henüz yok; 05 sonrası da 0 olmalı)'
              when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('dues_currency', 'deposit_currency')) = 2 and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('dues_currency', 'deposit_currency') and udt_schema = 'public' and udt_name = 'currency_code' and is_nullable = 'NO' and column_default like '''TRY''::%') = 2 then 'BİLGİ: zaten var; 03 zararsız'
              else 'DUR: sütunlar eksik ya da başka türde — elle incele' end
  union all
  select 5, 'Fiyatı dövizli olup aidatı ya da depozitosu yazılı ilan sayısı', (select x.n from xmltable('/table/row' passing query_to_xml('select count(*)::text as n from public.properties where currency <> ''TRY'' and (dues is not null or deposit is not null)', false, false, '') columns n text path 'n') x limit 1),
         'BİLGİ: bu tutarlar ₺ sayılmaya devam eder; ofis ilanı açıp para birimini seçebilir'
  union all
  select 6, '1 dakikadan uzun açık işlem', (select count(*) from pg_stat_activity where backend_type = 'client backend' and xact_start < now() - interval '1 minute' and pid <> pg_backend_pid())::text,
         case when (select count(*) from pg_stat_activity where backend_type = 'client backend' and xact_start < now() - interval '1 minute' and pid <> pg_backend_pid()) = 0 then 'TAMAM' else 'DUR: uzun işlem tablo kilidini bekletir; bitmesini bekleyin' end
) kontroller
order by sira;
