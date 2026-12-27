-- =============================================================================
-- Mahalle noktaları (supabase/pending/20270622000001_neighborhood_points.sql, MN) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- 1–7. satırlar 02'nin aynı numaralı satırlarıyla AYNI (arada kayıt değişmediyse); 9 ve 10 TAMAM olmalı.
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
  select b.ilce, b.slug, n.id, n.name, n.latitude, n.longitude,
         case when n.id is null then 'yok'
              when md5(n.latitude::text || ',' || n.longitude::text) = b.ozet then 'dolu'
              when n.latitude is null and n.longitude is null and k.ozet = b.ozet then 'boş'
              else 'farklı' end as durum
    from beklenen b
    left join (public.neighborhoods n join public.districts d on d.id = n.district_id join public.cities c on c.id = d.city_id and c.slug = 'ankara')
      on d.slug = b.ilce and n.slug = b.slug
    left join kayit k on k.id = n.id
)
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Mahalle kayıtları, noktalar dışında' as kontrol, (select count(*)::text || ' · ' || md5(coalesce(string_agg(md5((to_jsonb(x) - 'latitude' - 'longitude')::text), '' order by x.id), '')) from public.neighborhoods x) as deger, 'KARŞILAŞTIR: 02, 1. satır' as durum
  union all
  select 2, 'İlanlar', (select count(*)::text || ' · ' || md5(coalesce(string_agg(md5((to_jsonb(x))::text), '' order by x.id), '')) from public.properties x), 'KARŞILAŞTIR: 02, 2. satır'
  union all
  select 3, 'İlanların kendi konum kayıtları', (select count(*)::text || ' · ' || md5(coalesce(string_agg(md5((to_jsonb(x))::text), '' order by x.property_id), '')) from public.property_locations x), 'KARŞILAŞTIR: 02, 3. satır'
  union all
  select 4, 'Müşteri ölçütü bölgeleri', (select count(*)::text || ' · ' || md5(coalesce(string_agg(md5((to_jsonb(x))::text), '' order by x.id), '')) from public.search_criteria_locations x), 'KARŞILAŞTIR: 02, 4. satır'
  union all
  select 5, 'Bölge sayfaları', (select count(*)::text || ' · ' || md5(coalesce(string_agg(md5((to_jsonb(x))::text), '' order by x.id), '')) from public.region_pages x), 'KARŞILAŞTIR: 02, 5. satır'
  union all
  select 6, 'İlçeler', (select count(*)::text || ' · ' || md5(coalesce(string_agg(md5((to_jsonb(x))::text), '' order by x.id), '')) from public.districts x), 'KARŞILAŞTIR: 02, 6. satır'
  union all
  select 7, 'Öteki mahallelerin noktaları', (select count(x.latitude)::text || ' · ' || md5(coalesce(string_agg(concat_ws(',', x.id, x.latitude, x.longitude), ';' order by x.id), '')) from public.neighborhoods x where not exists (select 1 from hedef h where h.id = x.id)), 'KARŞILAŞTIR: 02, 7. satır'
  union all
  select 8, 'Toplam mahalle / noktalı mahalle', concat_ws(' / ', (select count(*) from public.neighborhoods), (select count(latitude) from public.neighborhoods)), 'BİLGİ: noktalı sayısı 02, 8. satırdan 12 eksik olmalı'
  union all
  select 9, '12 mahallenin noktası boş ve eski değeri kayıtlı', (select count(*) from hedef where durum = 'boş')::text, case when (select count(*) from hedef where durum = 'boş') = 12 and (select count(*) from kayit) = 12 then 'TAMAM' else 'HATA: 05 ile geri alın' end
  union all
  select 10, 'Geri dönüş kaydı istemciye kapalı', (exists (select 1 from pg_class t where t.oid = to_regclass('public.neighborhood_points_log') and t.relrowsecurity) and not exists (select 1 from information_schema.role_table_grants g where g.table_schema = 'public' and g.table_name = 'neighborhood_points_log' and g.grantee in ('anon', 'authenticated', 'service_role', 'PUBLIC')))::text, case when exists (select 1 from pg_class t where t.oid = to_regclass('public.neighborhood_points_log') and t.relrowsecurity) and not exists (select 1 from information_schema.role_table_grants g where g.table_schema = 'public' and g.table_name = 'neighborhood_points_log' and g.grantee in ('anon', 'authenticated', 'service_role', 'PUBLIC')) then 'TAMAM' else 'HATA: kayıt tablosunun yetkisi beklenen değil' end
  union all
  select 11, 'karay_schema_version() (değişmemeli)', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ: 01''in 2. satırıyla aynı olmalı'
) kontrol
order by sira;
