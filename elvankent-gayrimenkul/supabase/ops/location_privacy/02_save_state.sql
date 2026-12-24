-- =============================================================================
-- Konum gizliliği (KG) (supabase/pending/20270615000001_location_privacy.sql) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Çıktıyı saklayın; 04 ile karşılaştırılır. Yalnız özet ve sayı yazar.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET şema sürümü' as ad,
         (case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end) as deger
  union all
  select 2, 'KAYDET sync_public_location gövde özeti',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.sync_public_location()')), 'yok')
  union all
  select 3, 'KAYDET ilan / konum kaydı sayısı',
         (select count(*) from public.properties)::text || ' / ' || (select count(*) from public.property_locations)::text
  union all
  select 4, 'KAYDET yayın noktası olan ilan sayısı',
         (select count(public_latitude) from public.properties)::text
  union all
  select 5, 'KAYDET updated_at özeti (03 değiştirmez; kimlik yazılmaz)',
         (select md5(coalesce(string_agg(id::text || extract(epoch from updated_at)::text, ',' order by id), '')) from public.properties)
  union all
  select 6, 'KAYDET yayın noktalarının özeti (nokta yazılmaz; 03 sonrası değişmesi beklenir)',
         (select md5(coalesce(string_agg(id::text || '|' || coalesce(public_latitude::text, '') || '|' || coalesce(public_longitude::text, ''), ',' order by id), '')) from public.properties)
  union all
  select 7, 'KAYDET ada / parsel değerlerinin özeti (değer yazılmaz)',
         (select md5(coalesce(string_agg(id::text || '|' || coalesce(btrim(block_no), '') || '|' || coalesce(btrim(parcel_no), ''), ',' order by id), '')) from public.properties where nullif(btrim(coalesce(block_no, '') || coalesce(parcel_no, '')), '') is not null)
) durum
order by sira;
