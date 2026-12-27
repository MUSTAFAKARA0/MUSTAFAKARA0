-- =============================================================================
-- Mahalle noktaları (supabase/pending/20270622000001_neighborhood_points.sql, MN) — 5/5 GERİ DÖNÜŞ (tek işlem)
--
-- 12 mahallenin eski noktası ve ilçe merkezine alınan ilanların eski yayın noktası kayıt tablolarından BİRLİKTE geri yazılır; bu betikte
-- koordinat yoktur. Kayıt eksik ya da değişmişse, bir mahalleye bu arada nokta girilmişse durur ve hiçbir şey değişmez.
-- Bu arada noktası, gösterimi ya da mahallesi değişmiş ilanın üstüne yazılmaz; atlananlar son satırda sayılır. Bitince iki tablo da kalkar.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
set transaction isolation level repeatable read;
-- İlana yazan bu işlem bitene kadar bekler; sitenin okuması beklemez. İkinci kilitte süre kısadır: karşılıklı beklemede bu işlem vazgeçer,
-- ilan kaydı sürer. Süre aşılırsa hiçbir şey değişmez; betik yeniden çalıştırılır. Kilitler işlemin ilk okumasından ÖNCE alınır
lock table public.property_locations in share row exclusive mode;
set local lock_timeout = '800ms';
lock table public.properties in share row exclusive mode;
set local lock_timeout = '3s';

do $geri$
declare
  v_ozet constant text := $ozet$select concat_ws(E'\n',
      (select count(*)::text || ' · ' || md5(coalesce(string_agg(md5((to_jsonb(x) - 'latitude' - 'longitude')::text), '' order by x.id), '')) from public.neighborhoods x),
      (select count(*)::text || ' · ' || md5(coalesce(string_agg(md5((to_jsonb(x) - case when exists (select 1 from mn_ilan i where i.id = x.id) then '{public_latitude,public_longitude}'::text[] else '{}'::text[] end)::text), '' order by x.id), '')) from public.properties x),
      (select count(*)::text || ' · ' || md5(coalesce(string_agg(md5((to_jsonb(x))::text), '' order by x.property_id), '')) from public.property_locations x),
      (select count(*)::text || ' · ' || md5(coalesce(string_agg(md5((to_jsonb(x))::text), '' order by x.id), '')) from public.search_criteria_locations x),
      (select count(*)::text || ' · ' || md5(coalesce(string_agg(md5((to_jsonb(x))::text), '' order by x.id), '')) from public.region_pages x),
      (select count(*)::text || ' · ' || md5(coalesce(string_agg(md5((to_jsonb(x))::text), '' order by x.id), '')) from public.districts x),
      (select count(x.latitude)::text || ' · ' || md5(coalesce(string_agg(concat_ws(',', x.id, x.latitude, x.longitude), ';' order by x.id), '')) from public.neighborhoods x where not exists (select 1 from mn_hedef h where h.id = x.id)),
      (select concat_ws(' · ', (select count(*) from public.audit_logs), (select count(*) from public.property_price_history), (select count(*) from public.property_public_prices), (select count(*) from public.match_events))))$ozet$;
  v_once text;
  v_sonra text;
begin
  if to_regclass('public.neighborhood_points_log') is null or to_regclass('public.neighborhood_points_listing_log') is null then
    raise exception 'DUR: geri alınacak kayıt yok (paket uygulanmamış)';
  end if;
  lock table public.neighborhoods in share row exclusive mode;
  create temporary table mn_hedef on commit drop as
  select n.id, b.ozet, k.old_latitude, k.old_longitude
    from (values
      ('etimesgut', 'balikuyumcu', 'b14f0236e4098bbbae8ee30850dd4492'),
      ('etimesgut', 'baglica', '7726d6c3508d6dfad30ee7ccfdec4846'),
      ('etimesgut', 'devlet', '7dcc42e8facd9cb1c8d6735ff1962773'),
      ('etimesgut', 'eryaman', '4f30aad3a50e5c5ddff8e7e6a938f033'),
      ('etimesgut', 'goksu', '82c7297ba55cc0a6295c6a2a7ae04d50'),
      ('etimesgut', 'tunahan', '55a125f84ad84dc0e27caf1fe1facae5'),
      ('etimesgut', 'yavuz-selim', 'da16111b8b8a6e92b1fdfc1bc8718094'),
      ('etimesgut', 'istasyon', '558502863692742eb2258999430c2008'),
      ('sincan', 'fatih', '3bc6af7e68639ebe2f16b6930317a4e4'),
      ('sincan', 'torekent', 'b17fde7f3fd4a3f4e76c5cdf723d362d'),
      ('sincan', 'yenicimsit', '2d5efdb1d739dcc4a71fc435c72a40fd'),
      ('sincan', 'ilyakut', '06a3d0b93a6d5e523626e053b87c73f1')
    ) b (ilce, slug, ozet)
    join public.districts d on d.slug = b.ilce
    join public.cities c on c.id = d.city_id and c.slug = 'ankara'
    join public.neighborhoods n on n.district_id = d.id and n.slug = b.slug and n.latitude is null and n.longitude is null
    join public.neighborhood_points_log k on k.neighborhood_id = n.id and md5(k.old_latitude::text || ',' || k.old_longitude::text) = b.ozet;
  if (select count(*) from mn_hedef) <> 12 or (select count(*) from public.neighborhood_points_log) <> 12 then
    raise exception 'DUR: 12 mahalleden yalnız % tanesi geri alınabilir durumda; 01 ve 02 çıktısına bakın', (select count(*) from mn_hedef);
  end if;
  if exists (select 1 from public.neighborhood_points_listing_log k left join mn_hedef h on h.id = k.neighborhood_id and h.old_latitude = k.old_latitude and h.old_longitude = k.old_longitude where h.id is null) then
    raise exception 'DUR: ilan kaydındaki eski nokta mahallenin eski noktasıyla aynı değil; 02 çıktısına bakın';
  end if;
  -- Yalnız geçişin yazdığı değeri, aynı mahalleyi ve aynı gösterimi taşıyan ilan
  create temporary table mn_ilan on commit drop as
  select p.id, k.old_latitude, k.old_longitude
    from public.neighborhood_points_listing_log k
    join public.properties p on p.id = k.property_id and p.neighborhood_id = k.neighborhood_id and p.location_precision = 'neighborhood'
     and p.public_latitude = k.new_latitude and p.public_longitude = k.new_longitude;
  execute v_ozet into v_once;
  update public.neighborhoods n set latitude = h.old_latitude, longitude = h.old_longitude from mn_hedef h where n.id = h.id;
  if exists (select 1 from mn_ilan) then
    -- 03'teki gibi tetikleyicisiz tek güncelleme
    set local session_replication_role = replica;
    update public.properties p set public_latitude = i.old_latitude, public_longitude = i.old_longitude from mn_ilan i where p.id = i.id;
    set local session_replication_role = origin;
  end if;
  execute v_ozet into v_sonra;
  if v_sonra is distinct from v_once
     or (select count(*) from mn_hedef h join public.neighborhoods n on n.id = h.id and md5(n.latitude::text || ',' || n.longitude::text) = h.ozet) <> 12
     or exists (select 1 from mn_ilan i join public.properties p on p.id = i.id where (p.public_latitude, p.public_longitude) is distinct from (i.old_latitude, i.old_longitude)) then
    raise exception 'KONTROL: sonuç beklenen değil; işlem geri alınıyor';
  end if;
  perform set_config('karays.mn_geri', (select count(*) from mn_ilan)::text, false);
  perform set_config('karays.mn_atlanan', ((select count(*) from public.neighborhood_points_listing_log) - (select count(*) from mn_ilan))::text, false);
  perform set_config('karays.mn_merkezde', (select count(*) from public.properties p join mn_hedef h on h.id = p.neighborhood_id join public.neighborhoods n on n.id = h.id join public.districts d on d.id = n.district_id
     where p.location_precision = 'neighborhood' and p.public_latitude = round(d.latitude, 6) and p.public_longitude = round(d.longitude, 6))::text, false);
end
$geri$;

drop table if exists public.neighborhood_points_listing_log;
drop table if exists public.neighborhood_points_log;

commit;

select (select count(*) from public.neighborhoods) as mahalle, (select count(latitude) from public.neighborhoods) as noktali,
       current_setting('karays.mn_geri', true) as geri_yazilan_ilan, current_setting('karays.mn_atlanan', true) as atlanan_ilan,
       current_setting('karays.mn_merkezde', true) as ilce_merkezinde_kalan_ilan;
