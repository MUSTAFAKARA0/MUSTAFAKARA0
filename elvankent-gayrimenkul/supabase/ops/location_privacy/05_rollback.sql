-- =============================================================================
-- Konum gizliliği (KG) — 5/5 GERİ DÖNÜŞ (20270615000001_location_privacy.sql dosyasını geri alır)
--
-- Bütün yaklaşık ilanlar mahalle merkezine alınır; ada / parsel kapalı kalır;
-- gösterim değişimi yayın noktasını güncellemeyi sürdürür. İlan, seçim, adres ve gerçek nokta kaydı değişmez; 03 yeniden çalıştırılabilir
-- ve aynı yayın noktalarını geri getirir (çapalar kapalı tabloda kalır).
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
begin
  if to_regclass('public.location_anchors') is null or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.sync_public_location()')) is distinct from '2a41aa8fc97c3fdc0b59f89bf4a7a613' then
    raise exception 'DUR: bu paket uygulanmamış; geri alınacak bir şey yok';
  end if;
  lock table public.property_locations, public.properties in share row exclusive mode;
end
$koruma$;

-- Yaklaşık gösterim = mahalle (yoksa ilçe) merkezi. İlandaki seçim (location_precision) DEĞİŞMEZ; 03 yeniden çalışınca yaklaşık nokta yine üretilir
create or replace function public._public_location(
  p_org uuid, p_property uuid, p_precision public.location_precision, p_lat numeric, p_lng numeric, p_district integer, p_neighborhood integer,
  out o_lat numeric, out o_lng numeric
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_lat is null or p_lng is null or p_precision <> 'exact' then
    o_lat := coalesce((select n.latitude from public.neighborhoods n where n.id = p_neighborhood),
                      (select d.latitude from public.districts d where d.id = p_district));
    o_lng := coalesce((select n.longitude from public.neighborhoods n where n.id = p_neighborhood),
                      (select d.longitude from public.districts d where d.id = p_district));
  else
    o_lat := p_lat;
    o_lng := p_lng;
  end if;
  o_lat := round(o_lat, 6);
  o_lng := round(o_lng, 6);
end;
$$;

alter table public.properties disable trigger user;
with yeni as (
  select p.id, r.o_lat, r.o_lng
    from public.properties p
    left join public.property_locations l on l.property_id = p.id
    cross join lateral public._public_location(p.organization_id, p.id, p.location_precision, l.latitude, l.longitude, p.district_id, p.neighborhood_id) r
   where p.location_precision = 'approximate' and (l.property_id is not null or p.public_latitude is not null)
)
update public.properties p
   set public_latitude = y.o_lat, public_longitude = y.o_lng
  from yeni y
 where y.id = p.id and (p.public_latitude, p.public_longitude) is distinct from (y.o_lat, y.o_lng);
alter table public.properties enable trigger user;

drop function if exists public._location_anchor(uuid, uuid, numeric, numeric);

do $kontrol$
begin
  if exists (select 1 from public.properties p join public.property_locations l on l.property_id = p.id
              where p.location_precision <> 'exact' and (p.public_latitude, p.public_longitude) is distinct from
                    (round(coalesce((select x.latitude from public.neighborhoods x where x.id = p.neighborhood_id), (select x.latitude from public.districts x where x.id = p.district_id)), 6), round(coalesce((select x.longitude from public.neighborhoods x where x.id = p.neighborhood_id), (select x.longitude from public.districts x where x.id = p.district_id)), 6))) then
    raise exception 'KONTROL: yaklaşık ilanlar mahalle merkezine alınamadı; işlem geri alınıyor';
  end if;
end
$kontrol$;

notify pgrst, 'reload schema';
commit;
