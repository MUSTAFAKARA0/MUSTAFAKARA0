-- =============================================================================
-- Konum verisi (supabase/pending/20270616000001_location_data.sql, KV) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- 04 ile karşılaştırılır: 2, 3 ve 4. satır değişmemeli (hiçbir bağ değişmez).
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET il / ilçe / mahalle sayısı' as ad, (select count(*) from public.cities)::text || ' / ' || (select count(*) from public.districts)::text || ' / ' || (select count(*) from public.neighborhoods)::text as deger
  union all
  select 2, 'KAYDET ilan konum bağları (sayı · özet; kimlik yazılmaz)', (select count(*)::text || ' · ' || md5(coalesce(string_agg(concat_ws('|', x.id, x.city_id, coalesce(x.district_id, 0), coalesce(x.neighborhood_id, 0)), ',' order by x.id), '')) from public.properties x)
  union all
  select 3, 'KAYDET müşteri ölçütü konum bağları (sayı · özet)', (select count(*)::text || ' · ' || md5(coalesce(string_agg(concat_ws('|', x.id, x.city_id, coalesce(x.district_id, 0), coalesce(x.neighborhood_id, 0)), ',' order by x.id), '')) from public.search_criteria_locations x)
  union all
  select 4, 'KAYDET bölge sayfası konum bağları (sayı · özet)', (select count(*)::text || ' · ' || md5(coalesce(string_agg(concat_ws('|', x.id, x.city_id, coalesce(x.district_id, 0), coalesce(x.neighborhood_id, 0)), ',' order by x.id), '')) from public.region_pages x)
  union all
  select 5, 'KAYDET ' || d.name || ' mahalle: ' || n.name, n.slug || ' · ' || coalesce(n.latitude::text, 'boş') || ', ' || coalesce(n.longitude::text, 'boş')
    from public.neighborhoods n join public.districts d on d.id = n.district_id join public.cities c on c.id = d.city_id and c.slug = 'ankara' where d.slug in ('etimesgut', 'sincan')
) durum
order by sira, ad;
