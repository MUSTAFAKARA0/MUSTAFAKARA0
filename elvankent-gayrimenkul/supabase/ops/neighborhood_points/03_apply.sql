-- =============================================================================
-- Mahalle noktaları (supabase/pending/20270622000001_neighborhood_points.sql, MN) — 3/5 UYGULAMA (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 depo dışında saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Hata olursa hiçbir şey değişmez. Yeniden çalışırsa bir şey değiştirmez.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 03_apply.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
-- Arada kaydedilen öteki kayıtlar işlem içi karşılaştırmayı bozmaz
set transaction isolation level repeatable read;
-- İlana yazan bu işlem bitene kadar bekler; sitenin okuması beklemez. İkinci kilitte süre kısadır: karşılıklı beklemede bu işlem vazgeçer,
-- ilan kaydı sürer. Süre aşılırsa hiçbir şey değişmez; betik yeniden çalıştırılır. Kilitler işlemin ilk okumasından ÖNCE alınır
lock table public.property_locations in share row exclusive mode;
set local lock_timeout = '800ms';
lock table public.properties in share row exclusive mode;
set local lock_timeout = '3s';

do $koruma$
declare surum text;
begin
  if to_regprocedure('public.karay_schema_version()') is null then
    raise exception 'DUR: karay_schema_version() yok (önceki migration''lar eksik)';
  end if;
  execute 'select public.karay_schema_version()' into surum;
  if surum is null or surum < '20261018000001' then
    raise exception 'DUR: şema sürümü % — en az 20261018000001 gerekir', surum;
  end if;
  if to_regclass('public.location_data_log') is null then
    raise exception 'DUR: önce location_data runbook''u (KV)';
  end if;
  if (select count(*) from public.districts d join public.cities c on c.id = d.city_id and c.slug = 'ankara'
       where d.slug in ('etimesgut', 'sincan') and d.latitude is not null and d.longitude is not null) <> 2 then
    raise exception 'DUR: ilçe merkezi eksik (01''in 7. satırı)';
  end if;
end
$koruma$;

-- ---- 20270622000001_neighborhood_points ------------------------------------------------
-- 1) Geri dönüş kaydı: eski nokta yalnız veritabanında durur; istemciye ve sunucu anahtarına kapalı
create table if not exists public.neighborhood_points_log (
  neighborhood_id integer primary key references public.neighborhoods (id),
  old_latitude numeric(9, 6) not null,
  old_longitude numeric(9, 6) not null,
  created_at timestamptz not null default now()
);
alter table public.neighborhood_points_log enable row level security;
revoke all on public.neighborhood_points_log from public, anon, authenticated, service_role;

-- İlan silinirken beklenmesin diye yabancı anahtar yok; silinen ilanın kaydı geri almada atlanır
create table if not exists public.neighborhood_points_listing_log (
  property_id uuid primary key,
  neighborhood_id integer not null references public.neighborhoods (id),
  old_latitude numeric(9, 6) not null,
  old_longitude numeric(9, 6) not null,
  new_latitude numeric(9, 6) not null,
  new_longitude numeric(9, 6) not null,
  created_at timestamptz not null default now()
);
alter table public.neighborhood_points_listing_log enable row level security;
revoke all on public.neighborhood_points_listing_log from public, anon, authenticated, service_role;

-- 2) 12 mahallenin noktası boşaltılır, o noktadaki "Sadece mahalle" ilanları ilçe merkezine alınır. Satır, il / ilçe / adres (slug) ve bugünkü noktanın md5 özetiyle bulunur; biri tutmazsa hiçbiri değişmez
do $nokta$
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
  v_sorun text;
begin
  -- İlana ve mahalleye yazan bekler, okuyan beklemez: açık bir ilan kaydı eski noktayı sonradan yazamaz
  lock table public.property_locations, public.properties, public.neighborhoods in share row exclusive mode;
  create temporary table mn_hedef on commit drop as
  select b.ilce, b.slug, b.ozet, n.id, n.latitude, n.longitude, round(d.latitude, 6) as merkez_enlem, round(d.longitude, 6) as merkez_boylam,
         case when n.id is null then 'yok'
              when md5(n.latitude::text || ',' || n.longitude::text) = b.ozet then 'dolu'
              when n.latitude is null and n.longitude is null and md5(k.old_latitude::text || ',' || k.old_longitude::text) = b.ozet then 'boş'
              else 'farklı' end as durum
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
    left join (public.neighborhoods n join public.districts d on d.id = n.district_id join public.cities c on c.id = d.city_id and c.slug = 'ankara')
      on d.slug = b.ilce and n.slug = b.slug
    left join public.neighborhood_points_log k on k.neighborhood_id = n.id;
  select string_agg(ilce || '/' || slug || ' (' || durum || ')', ', ' order by ilce, slug) into v_sorun from mn_hedef where durum in ('yok', 'farklı');
  if v_sorun is not null then
    raise exception 'DUR: beklenmeyen mahalle kaydı: %', v_sorun;
  end if;
  if exists (select 1 from mn_hedef where merkez_enlem is null or merkez_boylam is null) then
    raise exception 'DUR: ilçe merkezi eksik (01''in 7. satırı)';
  end if;
  -- Koşul her ofiste ve her durumda (taslak, yayında, çöp kutusunda) aynıdır
  create temporary table mn_ilan on commit drop as
  select p.id, h.id as mahalle, p.public_latitude as enlem, p.public_longitude as boylam, h.merkez_enlem, h.merkez_boylam
    from public.properties p join mn_hedef h on h.id = p.neighborhood_id
   where p.location_precision = 'neighborhood' and md5(p.public_latitude::text || ',' || p.public_longitude::text) = h.ozet;
  execute v_ozet into v_once;

  insert into public.neighborhood_points_log (neighborhood_id, old_latitude, old_longitude)
  select id, latitude, longitude from mn_hedef where durum = 'dolu'
  on conflict (neighborhood_id) do nothing;
  update public.neighborhoods n set latitude = null, longitude = null from mn_hedef h where n.id = h.id and h.durum = 'dolu';

  insert into public.neighborhood_points_listing_log as k (property_id, neighborhood_id, old_latitude, old_longitude, new_latitude, new_longitude)
  select id, mahalle, enlem, boylam, merkez_enlem, merkez_boylam from mn_ilan
  on conflict (property_id) do update
    set neighborhood_id = excluded.neighborhood_id, old_latitude = excluded.old_latitude, old_longitude = excluded.old_longitude,
        new_latitude = excluded.new_latitude, new_longitude = excluded.new_longitude, created_at = now();
  if exists (select 1 from mn_ilan) then
    -- Tetikleyicisiz tek güncelleme: updated_at oynamaz, çöp kutusundaki ilan da yazılabilir. Yalnız bu işlemde ve yalnız bu iki sütunda;
    -- iki sütun da hiçbir anahtarda ya da kısıtta yer almaz
    set local session_replication_role = replica;
    update public.properties p set public_latitude = i.merkez_enlem, public_longitude = i.merkez_boylam from mn_ilan i where p.id = i.id;
    set local session_replication_role = origin;
  end if;

  execute v_ozet into v_sonra;
  if v_sonra is distinct from v_once then
    raise exception 'KONTROL: beklenen noktaların dışında bir kayıt değişti; işlem geri alınıyor';
  end if;
  if (select count(*) from mn_hedef h join public.neighborhoods n on n.id = h.id and n.latitude is null and n.longitude is null
        join public.neighborhood_points_log k on k.neighborhood_id = h.id and md5(k.old_latitude::text || ',' || k.old_longitude::text) = h.ozet) <> 12
     or (select count(*) from public.neighborhood_points_log) <> 12 then
    raise exception 'KONTROL: boşalan ya da kaydı tutulan nokta sayısı 12 değil; işlem geri alınıyor';
  end if;
  if exists (select 1 from mn_ilan i left join public.properties p on p.id = i.id and p.public_latitude = i.merkez_enlem and p.public_longitude = i.merkez_boylam
               left join public.neighborhood_points_listing_log k on k.property_id = i.id and k.old_latitude = i.enlem and k.old_longitude = i.boylam
              where p.id is null or k.property_id is null) then
    raise exception 'KONTROL: ilçe merkezine alınmayan ya da kaydı tutulmayan ilan var; işlem geri alınıyor';
  end if;
end
$nokta$;

-- ---- gövde sonu ---------------------------------------------------------------------

commit;

select (select count(*) from public.neighborhoods) as mahalle, (select count(latitude) from public.neighborhoods) as noktali, (select count(*) from public.neighborhood_points_log) as kayit,
       (select count(*) from public.neighborhood_points_listing_log) as merkeze_alinan_ilan;
