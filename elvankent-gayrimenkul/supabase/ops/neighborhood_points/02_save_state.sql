-- =============================================================================
-- Mahalle noktaları (supabase/pending/20270622000001_neighborhood_points.sql, MN) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Uygulamadan ÖNCE ve geri dönüşten ÖNCE çalıştırın; çıktıyı DEPO DIŞINDA saklayın. Kişi verisi yazdırılmaz.
-- =============================================================================
with beklenen (ilce, slug, ozet) as (values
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
),
kayit as (
  select k.id, k.ozet
    from xmltable('/table/row' passing query_to_xml(case when to_regclass('public.neighborhood_points_log') is null then 'select 0 as id, 0 as ozet where false'
           else 'select neighborhood_id as id, md5(old_latitude::text || '','' || old_longitude::text) as ozet from public.neighborhood_points_log' end, false, false, '')
         columns id integer path 'id', ozet text path 'ozet') k
),
hedef as (
  select b.ilce, b.slug, b.ozet, n.id, n.latitude, n.longitude,
         case when n.id is null then 'yok'
              when md5(n.latitude::text || ',' || n.longitude::text) = b.ozet then 'dolu'
              when n.latitude is null and n.longitude is null and k.ozet = b.ozet then 'boş'
              else 'farklı' end as durum
    from beklenen b
    left join (public.neighborhoods n join public.districts d on d.id = n.district_id join public.cities c on c.id = d.city_id and c.slug = 'ankara')
      on d.slug = b.ilce and n.slug = b.slug
    left join kayit k on k.id = n.id
),
ilan_kayit as (
  select k.id, k.mahalle, k.enlem, k.boylam
    from xmltable('/table/row' passing query_to_xml(case when to_regclass('public.neighborhood_points_listing_log') is null then 'select 0 as id, 0 as mahalle, 0 as enlem, 0 as boylam where false'
           else 'select property_id as id, neighborhood_id as mahalle, new_latitude as enlem, new_longitude as boylam from public.neighborhood_points_listing_log' end, false, false, '')
         columns id uuid path 'id', mahalle integer path 'mahalle', enlem numeric path 'enlem', boylam numeric path 'boylam') k
),
eski_noktada as (
  select p.id, p.location_precision = 'neighborhood' as mahalle_gosterimi
    from public.properties p join hedef h on h.id = p.neighborhood_id
   where md5(p.public_latitude::text || ',' || p.public_longitude::text) = h.ozet
),
nokta_ilan as (
  select id from eski_noktada where mahalle_gosterimi
  union
  select id from ilan_kayit
)
select sira, ad, deger from (
  select 1 as sira, 'KAYDET mahalle kayıtları, noktalar dışında' as ad, (select count(*)::text || ' · ' || md5(coalesce(string_agg(md5((to_jsonb(x) - 'latitude' - 'longitude')::text), '' order by x.id), '')) from public.neighborhoods x) as deger
  union all
  select 2, 'KAYDET ilanlar (10. satırdakilerin yayın noktası dışında)', (select count(*)::text || ' · ' || md5(coalesce(string_agg(md5((to_jsonb(x) - case when x.id in (select i.id from nokta_ilan i) then '{public_latitude,public_longitude}'::text[] else '{}'::text[] end)::text), '' order by x.id), '')) from public.properties x)
  union all
  select 3, 'KAYDET ilanların kendi konum kayıtları', (select count(*)::text || ' · ' || md5(coalesce(string_agg(md5((to_jsonb(x))::text), '' order by x.property_id), '')) from public.property_locations x)
  union all
  select 4, 'KAYDET müşteri ölçütü bölgeleri', (select count(*)::text || ' · ' || md5(coalesce(string_agg(md5((to_jsonb(x))::text), '' order by x.id), '')) from public.search_criteria_locations x)
  union all
  select 5, 'KAYDET bölge sayfaları', (select count(*)::text || ' · ' || md5(coalesce(string_agg(md5((to_jsonb(x))::text), '' order by x.id), '')) from public.region_pages x)
  union all
  select 6, 'KAYDET ilçeler', (select count(*)::text || ' · ' || md5(coalesce(string_agg(md5((to_jsonb(x))::text), '' order by x.id), '')) from public.districts x)
  union all
  select 7, 'KAYDET öteki mahallelerin noktaları', (select count(x.latitude)::text || ' · ' || md5(coalesce(string_agg(concat_ws(',', x.id, x.latitude, x.longitude), ';' order by x.id), '')) from public.neighborhoods x where not exists (select 1 from hedef h where h.id = x.id))
  union all
  select 8, 'KAYDET toplam mahalle / noktalı mahalle', concat_ws(' / ', (select count(*) from public.neighborhoods), (select count(latitude) from public.neighborhoods))
  union all
  select 9, 'KAYDET 12 mahallenin bugünkü noktası (çıktıyı depo dışında saklayın)', (select string_agg(concat_ws(' ', h.ilce || '/' || h.slug, coalesce(h.latitude::text, 'boş'), coalesce(h.longitude::text, 'boş')), ' | ' order by h.ilce, h.slug) from hedef h)
  union all
  select 10, 'KAYDET ilçe merkezine alınan / alınacak ilan: yayında / yayında değil / çöp kutusunda / ofis', (select concat_ws(' / ', count(*) filter (where p.deleted_at is null and p.status = 'published'), count(*) filter (where p.deleted_at is null and p.status <> 'published'), count(*) filter (where p.deleted_at is not null), count(distinct p.organization_id)) from public.properties p where p.id in (select i.id from nokta_ilan i))
  union all
  select 11, 'KAYDET 10. satırdaki ilanlar: kimlik, mahalle, bugünkü yayın noktası (çıktıyı depo dışında saklayın)', (select string_agg(concat_ws(' ', p.id, h.ilce || '/' || h.slug, p.public_latitude, p.public_longitude), ' | ' order by p.id)
           from public.properties p left join hedef h on h.id = p.neighborhood_id where p.id in (select i.id from nokta_ilan i))
) durum
order by sira;
