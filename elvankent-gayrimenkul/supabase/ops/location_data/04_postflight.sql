-- =============================================================================
-- Konum verisi (supabase/pending/20270616000001_location_data.sql, KV) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Beklenen: 2–4, 02'nin aynı numaralı satırlarıyla AYNI (arada kayıt eklenmediyse); 5–10 TAMAM.
-- =============================================================================
select sira, ad as kontrol, deger, durum from (
  select o.sira, o.ad, o.deger, 'BİLGİ: 02 ile karşılaştırın' as durum from (
  select 1 as sira, 'KAYDET il / ilçe / mahalle sayısı' as ad, (select count(*) from public.cities)::text || ' / ' || (select count(*) from public.districts)::text || ' / ' || (select count(*) from public.neighborhoods)::text as deger
  union all
  select 2, 'KAYDET ilan konum bağları (sayı · özet; kimlik yazılmaz)', (select count(*)::text || ' · ' || md5(coalesce(string_agg(concat_ws('|', x.id, x.city_id, coalesce(x.district_id, 0), coalesce(x.neighborhood_id, 0)), ',' order by x.id), '')) from public.properties x)
  union all
  select 3, 'KAYDET müşteri ölçütü konum bağları (sayı · özet)', (select count(*)::text || ' · ' || md5(coalesce(string_agg(concat_ws('|', x.id, x.city_id, coalesce(x.district_id, 0), coalesce(x.neighborhood_id, 0)), ',' order by x.id), '')) from public.search_criteria_locations x)
  union all
  select 4, 'KAYDET bölge sayfası konum bağları (sayı · özet)', (select count(*)::text || ' · ' || md5(coalesce(string_agg(concat_ws('|', x.id, x.city_id, coalesce(x.district_id, 0), coalesce(x.neighborhood_id, 0)), ',' order by x.id), '')) from public.region_pages x)
  ) o
  union all
  select 5, 'İl 81, ilçe 973 (en az)', (select count(*) from public.cities)::text || ' / ' || (select count(*) from public.districts)::text,
         case when (select count(*) from public.cities) >= 81 and (select count(*) from public.districts) >= 973 then 'TAMAM' else 'HATA' end
  union all
  select 6, 'Mahalle: Etimesgut 39 (noktalı 10), Sincan 57 (noktalı 10)',
         (select string_agg(x.s, ' · ' order by x.s) from (select d.slug || ' ' || count(*) || ' (' || count(n.latitude) || ')' as s from public.neighborhoods n join public.districts d on d.id = n.district_id join public.cities c on c.id = d.city_id and c.slug = 'ankara' where d.slug in ('etimesgut', 'sincan') group by d.slug) x),
         case when not ((select count(*) from public.cities) < 81
     or (select count(*) from public.districts) < 973
     or (select count(*) from public.neighborhoods n join public.districts d on d.id = n.district_id join public.cities c on c.id = d.city_id and c.slug = 'ankara' where d.slug = 'etimesgut') <> 39
     or (select count(*) from public.neighborhoods n join public.districts d on d.id = n.district_id join public.cities c on c.id = d.city_id and c.slug = 'ankara' where d.slug = 'sincan') <> 57
     or (select count(n.latitude) from public.neighborhoods n join public.districts d on d.id = n.district_id join public.cities c on c.id = d.city_id and c.slug = 'ankara' where d.slug = 'etimesgut') <> 10
     or (select count(n.latitude) from public.neighborhoods n join public.districts d on d.id = n.district_id join public.cities c on c.id = d.city_id and c.slug = 'ankara' where d.slug = 'sincan') <> 10) then 'TAMAM' else 'HATA' end
  union all
  select 7, 'Yinelenen mahalle adı', (select count(*) from (select 1 from public.neighborhoods n join public.districts d on d.id = n.district_id join public.cities c on c.id = d.city_id and c.slug = 'ankara' where d.slug in ('etimesgut', 'sincan') group by d.id, replace(n.slug, '-', '') having count(*) > 1) x)::text, case when (select count(*) from (select 1 from public.neighborhoods n join public.districts d on d.id = n.district_id join public.cities c on c.id = d.city_id and c.slug = 'ankara' where d.slug in ('etimesgut', 'sincan') group by d.id, replace(n.slug, '-', '') having count(*) > 1) x) = 0 then 'TAMAM' else 'HATA' end
  union all
  select 8, 'İlçe merkezinden aşırı uzak nokta', (select count(*) from public.neighborhoods n join public.districts d on d.id = n.district_id join public.cities c on c.id = d.city_id and c.slug = 'ankara' where d.slug in ('etimesgut', 'sincan') and n.latitude is not null
             and sqrt(power((n.latitude - d.latitude) * 111.0, 2) + power((n.longitude - d.longitude) * 85.2, 2)) > case d.slug when 'etimesgut' then 25 else 50 end)::text, case when (select count(*) from public.neighborhoods n join public.districts d on d.id = n.district_id join public.cities c on c.id = d.city_id and c.slug = 'ankara' where d.slug in ('etimesgut', 'sincan') and n.latitude is not null
             and sqrt(power((n.latitude - d.latitude) * 111.0, 2) + power((n.longitude - d.longitude) * 85.2, 2)) > case d.slug when 'etimesgut' then 25 else 50 end) = 0 then 'TAMAM' else 'HATA' end
  union all
  select 9, 'Sitedeki noktası eski merkezde kalan ilan', (select count(*) from public.properties p join public.property_locations l on l.property_id = p.id join public.districts d on d.id = p.district_id left join public.neighborhoods n on n.id = p.neighborhood_id
           where p.location_precision = 'neighborhood' and p.deleted_at is null and d.slug in ('etimesgut', 'sincan')
             and (p.public_latitude, p.public_longitude) is distinct from (coalesce(n.latitude, d.latitude), coalesce(n.longitude, d.longitude)))::text, case when (select count(*) from public.properties p join public.property_locations l on l.property_id = p.id join public.districts d on d.id = p.district_id left join public.neighborhoods n on n.id = p.neighborhood_id
           where p.location_precision = 'neighborhood' and p.deleted_at is null and d.slug in ('etimesgut', 'sincan')
             and (p.public_latitude, p.public_longitude) is distinct from (coalesce(n.latitude, d.latitude), coalesce(n.longitude, d.longitude))) = 0 then 'TAMAM' else 'HATA' end
  union all
  select 10, 'Geri dönüş kaydı istemciye kapalı', (exists (select 1 from pg_class t where t.oid = to_regclass('public.location_data_log') and t.relrowsecurity) and not exists (select 1 from information_schema.role_table_grants g where g.table_schema = 'public' and g.table_name = 'location_data_log' and g.grantee in ('anon', 'authenticated', 'PUBLIC')))::text, case when (exists (select 1 from pg_class t where t.oid = to_regclass('public.location_data_log') and t.relrowsecurity) and not exists (select 1 from information_schema.role_table_grants g where g.table_schema = 'public' and g.table_name = 'location_data_log' and g.grantee in ('anon', 'authenticated', 'PUBLIC'))) then 'TAMAM' else 'HATA' end
) kontroller
order by sira;
