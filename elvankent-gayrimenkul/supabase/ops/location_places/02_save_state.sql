-- =============================================================================
-- Konum kayıt türleri (supabase/pending/20270616000004_location_places.sql, KY) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- 04 ile karşılaştırılır: 1–4. satır değişmemeli.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'KAYDET mahalle kayıtları (sayı · özet; tür hariç)' as kontrol, (select count(*)::text || ' · ' || md5(coalesce(string_agg(concat_ws('|', n.id, n.district_id, n.name, n.slug, coalesce(n.latitude::text, ''), coalesce(n.longitude::text, '')), ',' order by n.id), '')) from public.neighborhoods n) as deger, 'KAYDET' as durum
  union all
  select 2, 'KAYDET ilan konum bağları (sayı · özet)', (select count(*)::text || ' · ' || md5(coalesce(string_agg(concat_ws('|', x.id, x.city_id, coalesce(x.district_id, 0), coalesce(x.neighborhood_id, 0)), ',' order by x.id), '')) from public.properties x), 'KAYDET'
  union all
  select 3, 'KAYDET müşteri ölçütü konum bağları (sayı · özet)', (select count(*)::text || ' · ' || md5(coalesce(string_agg(concat_ws('|', x.id, x.city_id, coalesce(x.district_id, 0), coalesce(x.neighborhood_id, 0)), ',' order by x.id), '')) from public.search_criteria_locations x), 'KAYDET'
  union all
  select 4, 'KAYDET bölge sayfası konum bağları (sayı · özet)', (select count(*)::text || ' · ' || md5(coalesce(string_agg(concat_ws('|', x.id, x.city_id, coalesce(x.district_id, 0), coalesce(x.neighborhood_id, 0)), ',' order by x.id), '')) from public.region_pages x), 'KAYDET'
  union all
  select 5, 'KAYDET eksik mahalle bildirimi (geri alma öncesi önemli)', (select x.n from xmltable('/table/row' passing query_to_xml(case when to_regclass('public.missing_neighborhood_reports') is null then 'select 0 as n' else 'select count(*) as n from public.missing_neighborhood_reports' end, false, false, '') columns n text path 'n') x), 'KAYDET'
) durum_kaydi
order by sira;
