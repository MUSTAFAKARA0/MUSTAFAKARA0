-- =============================================================================
-- Konum verisi (KV) — 5/5 GERİ DÖNÜŞ (20270616000001_location_data.sql'i geri alır)
--
-- Eski ad ve noktalar kayıttan geri yazılır. Yalnız bu geçişin eklediği ve hiçbir ilan, müşteri ölçütü ya da bölge sayfasında
-- KULLANILMAYAN satırlar silinir; kullanılan satır yerinde kalır (bağ kopmaz). Sondaki sayılar 02 ile karşılaştırılır.
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
begin
  if to_regclass('public.location_data_log') is null then
    raise exception 'DUR: geri dönüş kaydı yok (KV uygulanmamış)';
  end if;
end
$koruma$;

-- Bu sırada yeni mahalleye kayıt yazılmasın (mahalle silinince ilanın bağı boşalırdı); okumalar sürer
lock table public.properties, public.region_pages, public.search_criteria_locations in share row exclusive mode;

update public.districts d set latitude = k.old_latitude, longitude = k.old_longitude
  from (select distinct on (row_id) * from public.location_data_log where kind = 'update' and level = 'district' order by row_id, id) k
 where d.id = k.row_id;
update public.neighborhoods n set name = k.old_name, latitude = k.old_latitude, longitude = k.old_longitude
  from (select distinct on (row_id) * from public.location_data_log where kind = 'update' and level = 'neighborhood' order by row_id, id) k
 where n.id = k.row_id;

update public.property_locations l
   set precision = 'neighborhood'
  from public.properties p left join public.neighborhoods n on n.id = p.neighborhood_id, public.districts d
 where p.id = l.property_id
   and p.location_precision = 'neighborhood'
   and p.deleted_at is null
   and d.id = p.district_id
   and (p.public_latitude, p.public_longitude) is distinct from (coalesce(n.latitude, d.latitude), coalesce(n.longitude, d.longitude))
   and (p.neighborhood_id in (select k.row_id from public.location_data_log k where k.kind = 'update' and k.level = 'neighborhood')
        or p.district_id in (select k.row_id from public.location_data_log k where k.kind = 'update' and k.level = 'district'));

delete from public.neighborhoods s
 where s.id in (select row_id from public.location_data_log where kind = 'insert' and level = 'neighborhood')
   and not exists (select 1 from public.properties a where a.neighborhood_id = s.id)
   and not exists (select 1 from public.region_pages a where a.neighborhood_id = s.id)
   and not exists (select 1 from public.search_criteria_locations a where a.neighborhood_id = s.id);
delete from public.districts s
 where s.id in (select row_id from public.location_data_log where kind = 'insert' and level = 'district')
   and not exists (select 1 from public.neighborhoods a where a.district_id = s.id)
   and not exists (select 1 from public.properties a where a.district_id = s.id)
   and not exists (select 1 from public.region_pages a where a.district_id = s.id)
   and not exists (select 1 from public.search_criteria_locations a where a.district_id = s.id);
delete from public.cities s
 where s.id in (select row_id from public.location_data_log where kind = 'insert' and level = 'city')
   and not exists (select 1 from public.districts a where a.city_id = s.id)
   and not exists (select 1 from public.properties a where a.city_id = s.id)
   and not exists (select 1 from public.region_pages a where a.city_id = s.id)
   and not exists (select 1 from public.search_criteria_locations a where a.city_id = s.id);

drop table if exists public.location_data_log;

commit;

select (select count(*) from public.cities) as il, (select count(*) from public.districts) as ilce, (select count(*) from public.neighborhoods) as mahalle;
