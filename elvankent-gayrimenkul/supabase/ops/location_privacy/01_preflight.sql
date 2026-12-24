-- =============================================================================
-- Konum gizliliği (KG) (supabase/pending/20270615000001_location_privacy.sql) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Geri dönüş (05) sonrası çıktı aynı olmalı. Yalnız sayı yazar; kişi, adres, koordinat yazmaz.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)' else 'İşaret yok (canlı ya da işaretsiz kopya)' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu?' as durum
  union all
  select 2, 'Şema sürümü — karay_schema_version()  [KAYDET]',
         (case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end),
         case when (case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end) = 'fonksiyon yok' or (case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end) < '20261018000001' then 'DUR: şema sürümü eski' else 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' end
  union all
  select 3, 'sync_public_location() gövdesi bilinen sürümlerden biri',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.sync_public_location()')) in ('763487b2b491062f1c94a850a39cd0a3', '2a41aa8fc97c3fdc0b59f89bf4a7a613'), false)::text,
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.sync_public_location()')) in ('763487b2b491062f1c94a850a39cd0a3', '2a41aa8fc97c3fdc0b59f89bf4a7a613') then 'TAMAM' else 'DUR: beklenmeyen tanım' end
  union all
  select 4, 'Güvenli rastgele üreteç (extensions.gen_random_bytes)',
         (to_regprocedure('extensions.gen_random_bytes(integer)') is not null)::text,
         case when (to_regprocedure('extensions.gen_random_bytes(integer)') is not null) then 'TAMAM' else 'DUR: pgcrypto extensions şemasında yok' end
  union all
  select 5, 'properties / property_locations üzerinde kapalı tetikleyici (03 hepsini açık bırakır)',
         (select count(*) from pg_trigger t where t.tgrelid in (to_regclass('public.properties'), to_regclass('public.property_locations')) and not t.tgisinternal and t.tgenabled <> 'O')::text,
         case when (select count(*) from pg_trigger t where t.tgrelid in (to_regclass('public.properties'), to_regclass('public.property_locations')) and not t.tgisinternal and t.tgenabled <> 'O') = 0 then 'TAMAM' else 'DUR: önce kapalı tetikleyicinin nedeni anlaşılmalı' end
  union all
  select 6, 'Yaklaşık gösterimli, gerçek noktası kayıtlı ilan / yayında, satılmış ya da kiralanmış olan',
         (select count(*) from public.properties p join public.property_locations l on l.property_id = p.id where p.location_precision = 'approximate' and l.latitude is not null and l.longitude is not null)::text || ' / ' || (select count(*) from public.properties p join public.property_locations l on l.property_id = p.id where p.location_precision = 'approximate' and l.latitude is not null and l.longitude is not null and p.status in ('published', 'sold', 'rented') and p.deleted_at is null)::text,
         'BİLGİ: 03 yayın noktasını yeniden üretir'
  union all
  select 7, 'Yalnız tek koordinatı dolu konum kaydı (enlem ya da boylam eksik)',
         (select count(*) from public.properties p join public.property_locations l on l.property_id = p.id where (l.latitude is null) <> (l.longitude is null))::text,
         'BİLGİ: 03 noktasız sayar (mahalle merkezi); panelde nokta yeniden seçilmeli'
  union all
  select 8, 'Yaklaşık gösterimli, konum kaydı olmayan ilan',
         (select count(*) from public.properties p left join public.property_locations l on l.property_id = p.id where p.location_precision = 'approximate' and l.property_id is null and p.public_latitude is not null)::text,
         'BİLGİ: 03 konum kaydı açar'
  union all
  select 9, 'Gösterim seçimi ile konum kaydı uyuşmayan ilan (noktası girilmiş) / ziyaretçiye açık olan',
         (select count(*) from public.properties p join public.property_locations l on l.property_id = p.id where l.latitude is not null and l.longitude is not null and l.precision <> p.location_precision)::text || ' / ' || (select count(*) from public.properties p join public.property_locations l on l.property_id = p.id where l.latitude is not null and l.longitude is not null and l.precision <> p.location_precision and p.status in ('published', 'sold', 'rented') and p.deleted_at is null)::text,
         'BİLGİ: 03 eşitler'
  union all
  select 10, 'Bunlardan: 03 ile yayın noktası değişecek / ziyaretçiye açık olan',
         (select count(*) from public.properties p join public.property_locations l on l.property_id = p.id where l.latitude is not null and l.longitude is not null and p.location_precision <> 'exact' and (p.public_latitude, p.public_longitude) = (l.latitude, l.longitude) and (l.latitude, l.longitude) is distinct from (coalesce((select x.latitude from public.neighborhoods x where x.id = p.neighborhood_id), (select x.latitude from public.districts x where x.id = p.district_id)), coalesce((select x.longitude from public.neighborhoods x where x.id = p.neighborhood_id), (select x.longitude from public.districts x where x.id = p.district_id))))::text || ' / ' || (select count(*) from public.properties p join public.property_locations l on l.property_id = p.id where l.latitude is not null and l.longitude is not null and p.location_precision <> 'exact' and (p.public_latitude, p.public_longitude) = (l.latitude, l.longitude) and (l.latitude, l.longitude) is distinct from (coalesce((select x.latitude from public.neighborhoods x where x.id = p.neighborhood_id), (select x.latitude from public.districts x where x.id = p.district_id)), coalesce((select x.longitude from public.neighborhoods x where x.id = p.neighborhood_id), (select x.longitude from public.districts x where x.id = p.district_id))) and p.status in ('published', 'sold', 'rented') and p.deleted_at is null)::text,
         'BİLGİ: 03 eşitler; 0 değilse sahibe bildirin'
  union all
  select 11, 'Bunlardan: "Tam konum" seçimi 03 ile yayına yansıyacak',
         (select count(*) from public.properties p join public.property_locations l on l.property_id = p.id where l.latitude is not null and l.longitude is not null and p.location_precision = 'exact' and (p.public_latitude, p.public_longitude) is distinct from (l.latitude, l.longitude))::text,
         'BİLGİ: 0 değilse 03''ten önce sahibe sorun'
  union all
  select 12, 'Noktası girilmemiş konum kaydında gösterim farkı',
         (select count(*) from public.properties p join public.property_locations l on l.property_id = p.id where not (l.latitude is not null and l.longitude is not null) and l.precision <> p.location_precision)::text,
         'BİLGİ: etkisiz (mahalle merkezi yayımlanır); 03 eşitler'
  union all
  select 13, 'Ada ya da parsel no sütunu dolu ilan / ziyaretçiye açık olan',
         (select count(*) from public.properties p where nullif(btrim(coalesce(p.block_no, '') || coalesce(p.parcel_no, '')), '') is not null)::text || ' / ' || (select count(*) from public.properties p where nullif(btrim(coalesce(p.block_no, '') || coalesce(p.parcel_no, '')), '') is not null and p.status in ('published', 'sold', 'rented') and p.deleted_at is null)::text,
         'BİLGİ: 03 kapalı tabloya taşır'
) kontroller
order by sira;
