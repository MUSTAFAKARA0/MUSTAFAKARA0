-- =============================================================================
-- Konum gizliliği (KG) (supabase/pending/20270615000001_location_privacy.sql) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Beklenen: HATA satırı yok, 1–10. satır TAMAM.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'sync_public_location yeni gövde; üç yeni tetikleyici etkin' as kontrol,
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.sync_public_location()')), 'yok') || ' · ' || (select count(*) from pg_trigger t where t.tgrelid = to_regclass('public.properties') and t.tgname in ('zz_property_parcels_capture', 'zz_properties_public_location', 'zz_properties_location_precision') and t.tgenabled = 'O')::text as deger,
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.sync_public_location()')) = '2a41aa8fc97c3fdc0b59f89bf4a7a613' and (select count(*) from pg_trigger t where t.tgrelid = to_regclass('public.properties') and t.tgname in ('zz_property_parcels_capture', 'zz_properties_public_location', 'zz_properties_location_precision') and t.tgenabled = 'O') = 3 then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Tanımı bu paketten farklı ya da eksik fonksiyon (6 fonksiyon)',
         (select count(*) from (values ('property_parcels_capture()', '2b1fbd92a70673e8e5d8c1d6cd71e8d9'), ('_location_anchor(uuid, uuid, numeric, numeric)', '6facbada7e56929fce97fbd2f1c65761'), ('_public_location(uuid, uuid, public.location_precision, numeric, numeric, integer, integer)', '8d5cda730e22a72e6cbf5be3a400eebd'), ('sync_public_location()', '2a41aa8fc97c3fdc0b59f89bf4a7a613'), ('properties_public_location()', 'fbd9fdc37fff33e58181de2a0757142e'), ('properties_location_precision_sync()', 'fca3c57142a3706ca47f669e0e12c383')) f(imza, ozet) where (select md5(btrim(regexp_replace(x.prosrc, '\s+', ' ', 'g'))) from pg_proc x where x.oid = to_regprocedure('public.' || f.imza)) is distinct from f.ozet)::text,
         case when (select count(*) from (values ('property_parcels_capture()', '2b1fbd92a70673e8e5d8c1d6cd71e8d9'), ('_location_anchor(uuid, uuid, numeric, numeric)', '6facbada7e56929fce97fbd2f1c65761'), ('_public_location(uuid, uuid, public.location_precision, numeric, numeric, integer, integer)', '8d5cda730e22a72e6cbf5be3a400eebd'), ('sync_public_location()', '2a41aa8fc97c3fdc0b59f89bf4a7a613'), ('properties_public_location()', 'fbd9fdc37fff33e58181de2a0757142e'), ('properties_location_precision_sync()', 'fca3c57142a3706ca47f669e0e12c383')) f(imza, ozet) where (select md5(btrim(regexp_replace(x.prosrc, '\s+', ' ', 'g'))) from pg_proc x where x.oid = to_regprocedure('public.' || f.imza)) is distinct from f.ozet) = 0 then 'TAMAM' else 'HATA' end
  union all
  select 3, 'Ofisi ilanın ofisiyle uyuşmayan ada / parsel kaydı / çapa bağı',
         (select count(*) from public.property_parcels x left join public.properties p on p.id = x.property_id and p.organization_id = x.organization_id where p.id is null)::text || ' / ' || (select count(*) from public.location_anchor_links x left join public.properties p on p.id = x.property_id and p.organization_id = x.organization_id left join public.location_anchors a on a.id = x.anchor_id and a.organization_id = x.organization_id where p.id is null or a.id is null)::text,
         case when (select count(*) from public.property_parcels x left join public.properties p on p.id = x.property_id and p.organization_id = x.organization_id where p.id is null) + (select count(*) from public.location_anchor_links x left join public.properties p on p.id = x.property_id and p.organization_id = x.organization_id left join public.location_anchors a on a.id = x.anchor_id and a.organization_id = x.organization_id where p.id is null or a.id is null) = 0 then 'TAMAM' else 'HATA' end
  union all
  select 4, 'property_parcels: RLS açık, ziyaretçi yetkisi yok, üye yalnız okur',
         (exists (select 1 from pg_class c where c.oid = to_regclass('public.property_parcels') and c.relrowsecurity) and not exists (select 1 from information_schema.role_table_grants g where g.table_schema = 'public' and g.table_name = 'property_parcels' and (g.grantee in ('anon', 'PUBLIC') or (g.grantee = 'authenticated' and g.privilege_type <> 'SELECT'))))::text,
         case when (exists (select 1 from pg_class c where c.oid = to_regclass('public.property_parcels') and c.relrowsecurity) and not exists (select 1 from information_schema.role_table_grants g where g.table_schema = 'public' and g.table_name = 'property_parcels' and (g.grantee in ('anon', 'PUBLIC') or (g.grantee = 'authenticated' and g.privilege_type <> 'SELECT')))) then 'TAMAM' else 'HATA' end
  union all
  select 5, 'İlan tablosunda dolu ada / parsel sütunu',
         (select count(*) from public.properties p where p.block_no is not null or p.parcel_no is not null)::text,
         case when (select count(*) from public.properties p where p.block_no is not null or p.parcel_no is not null) = 0 then 'TAMAM' else 'HATA' end
  union all
  select 6, 'location_anchors, location_anchor_links ve hesap fonksiyonları: RLS açık, hiçbir istemci rolünün yetkisi ve okuma kuralı yok',
         ((select count(*) from pg_class c where c.oid in (to_regclass('public.location_anchors'), to_regclass('public.location_anchor_links')) and c.relrowsecurity) = 2 and not exists (select 1 from information_schema.role_table_grants g where g.table_schema = 'public' and g.table_name in ('location_anchors', 'location_anchor_links') and g.grantee in ('anon', 'authenticated', 'PUBLIC', 'service_role')) and not exists (select 1 from pg_policies x where x.schemaname = 'public' and x.tablename in ('location_anchors', 'location_anchor_links')) and not exists (select 1 from pg_proc x cross join (values ('anon'), ('authenticated'), ('service_role')) r(rol) where x.pronamespace = 'public'::regnamespace and x.proname in ('_location_anchor', '_public_location') and has_function_privilege(r.rol, x.oid, 'execute')))::text,
         case when ((select count(*) from pg_class c where c.oid in (to_regclass('public.location_anchors'), to_regclass('public.location_anchor_links')) and c.relrowsecurity) = 2 and not exists (select 1 from information_schema.role_table_grants g where g.table_schema = 'public' and g.table_name in ('location_anchors', 'location_anchor_links') and g.grantee in ('anon', 'authenticated', 'PUBLIC', 'service_role')) and not exists (select 1 from pg_policies x where x.schemaname = 'public' and x.tablename in ('location_anchors', 'location_anchor_links')) and not exists (select 1 from pg_proc x cross join (values ('anon'), ('authenticated'), ('service_role')) r(rol) where x.pronamespace = 'public'::regnamespace and x.proname in ('_location_anchor', '_public_location') and has_function_privilege(r.rol, x.oid, 'execute'))) then 'TAMAM' else 'HATA' end
  union all
  select 7, 'Gerçek noktaya uzaklığı 50–300 m dışında kalan yaklaşık ilan',
         (select count(*) from public.properties p join public.property_locations l on l.property_id = p.id where p.location_precision = 'approximate' and l.latitude is not null and l.longitude is not null and (p.public_latitude is null or p.public_longitude is null or (6371000 * 2 * asin(least(1, sqrt(power(sin(radians((p.public_latitude - l.latitude)::float8 / 2)), 2) + cos(radians(l.latitude::float8)) * cos(radians(p.public_latitude::float8)) * power(sin(radians((p.public_longitude - l.longitude)::float8 / 2)), 2))))) not between 50 and 300))::text,
         case when (select count(*) from public.properties p join public.property_locations l on l.property_id = p.id where p.location_precision = 'approximate' and l.latitude is not null and l.longitude is not null and (p.public_latitude is null or p.public_longitude is null or (6371000 * 2 * asin(least(1, sqrt(power(sin(radians((p.public_latitude - l.latitude)::float8 / 2)), 2) + cos(radians(l.latitude::float8)) * cos(radians(p.public_latitude::float8)) * power(sin(radians((p.public_longitude - l.longitude)::float8 / 2)), 2))))) not between 50 and 300)) = 0 then 'TAMAM' else 'HATA' end
  union all
  select 8, 'Konum kaydı olmayan, mahalle merkezinde de olmayan yaklaşık ilan',
         (select count(*) from public.properties p left join public.property_locations l on l.property_id = p.id where p.location_precision = 'approximate' and p.public_latitude is not null and p.public_longitude is not null and (l.property_id is null or not (l.latitude is not null and l.longitude is not null)) and (p.public_latitude, p.public_longitude) is distinct from (round(coalesce((select x.latitude from public.neighborhoods x where x.id = p.neighborhood_id), (select x.latitude from public.districts x where x.id = p.district_id)), 6), round(coalesce((select x.longitude from public.neighborhoods x where x.id = p.neighborhood_id), (select x.longitude from public.districts x where x.id = p.district_id)), 6)))::text,
         case when (select count(*) from public.properties p left join public.property_locations l on l.property_id = p.id where p.location_precision = 'approximate' and p.public_latitude is not null and p.public_longitude is not null and (l.property_id is null or not (l.latitude is not null and l.longitude is not null)) and (p.public_latitude, p.public_longitude) is distinct from (round(coalesce((select x.latitude from public.neighborhoods x where x.id = p.neighborhood_id), (select x.latitude from public.districts x where x.id = p.district_id)), 6), round(coalesce((select x.longitude from public.neighborhoods x where x.id = p.neighborhood_id), (select x.longitude from public.districts x where x.id = p.district_id)), 6))) = 0 then 'TAMAM' else 'HATA' end
  union all
  select 9, 'Gösterim seçimi ile konum kaydı uyuşmayan ilan',
         (select count(*) from public.properties p join public.property_locations l on l.property_id = p.id where l.precision <> p.location_precision or (p.location_precision = 'neighborhood' and (p.public_latitude, p.public_longitude) is distinct from (round(coalesce((select x.latitude from public.neighborhoods x where x.id = p.neighborhood_id), (select x.latitude from public.districts x where x.id = p.district_id)), 6), round(coalesce((select x.longitude from public.neighborhoods x where x.id = p.neighborhood_id), (select x.longitude from public.districts x where x.id = p.district_id)), 6))))::text,
         case when (select count(*) from public.properties p join public.property_locations l on l.property_id = p.id where l.precision <> p.location_precision or (p.location_precision = 'neighborhood' and (p.public_latitude, p.public_longitude) is distinct from (round(coalesce((select x.latitude from public.neighborhoods x where x.id = p.neighborhood_id), (select x.latitude from public.districts x where x.id = p.district_id)), 6), round(coalesce((select x.longitude from public.neighborhoods x where x.id = p.neighborhood_id), (select x.longitude from public.districts x where x.id = p.district_id)), 6)))) = 0 then 'TAMAM' else 'HATA' end
  union all
  select 10, 'Kapalı kalan tetikleyici',
         (select count(*) from pg_trigger t where t.tgrelid in (to_regclass('public.properties'), to_regclass('public.property_locations')) and not t.tgisinternal and t.tgenabled <> 'O')::text,
         case when (select count(*) from pg_trigger t where t.tgrelid in (to_regclass('public.properties'), to_regclass('public.property_locations')) and not t.tgisinternal and t.tgenabled <> 'O') = 0 then 'TAMAM' else 'HATA' end
  union all
  select 11, 'Yayın noktalarının özeti (yaklaşık ilan varsa 02 ile FARKLI)',
         (select md5(coalesce(string_agg(id::text || '|' || coalesce(public_latitude::text, '') || '|' || coalesce(public_longitude::text, ''), ',' order by id), '')) from public.properties),
         'BİLGİ'
  union all
  select 12, 'İlan / konum kaydı sayısı (ilan 02 ile AYNI; konum kaydı, 01''in 8. satırı kadar artar)',
         (select count(*) from public.properties)::text || ' / ' || (select count(*) from public.property_locations)::text,
         'BİLGİ'
  union all
  select 13, 'Yayın noktası olan ilan sayısı (02 ile AYNI; mahalle merkezi tanımsızsa azalabilir)',
         (select count(public_latitude) from public.properties)::text,
         'BİLGİ'
  union all
  select 14, 'updated_at özeti (arada ilan düzenlenmediyse 02 ile AYNI)',
         (select md5(coalesce(string_agg(id::text || extract(epoch from updated_at)::text, ',' order by id), '')) from public.properties),
         'BİLGİ'
  union all
  select 15, 'Ada / parsel değerlerinin özeti (02 ile AYNI)',
         (select md5(coalesce(string_agg(property_id::text || '|' || coalesce(block_no, '') || '|' || coalesce(parcel_no, ''), ',' order by property_id), '')) from public.property_parcels where block_no is not null or parcel_no is not null),
         'BİLGİ'
) kontroller
order by sira;
