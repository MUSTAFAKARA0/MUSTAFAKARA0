-- =============================================================================
-- Mahalle noktaları (supabase/pending/20270622000001_neighborhood_points.sql, MN) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- "durum" sütununda DUR varsa 03 UYGULANMAZ. Çıktıda koordinat, ofis adı ya da kişi verisi yoktur.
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
  select 1 as sira, 'Ortam işareti' as kontrol, case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı' else 'İşaret yok (canlı ya da işaretsiz kopya)' end as deger, 'BİLGİ: uygulamanın kullandığı proje bu mu?' as durum
  union all
  select 2, 'Şema sürümü — karay_schema_version()', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, case when case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end between '20261018000001' and '99999999999999' then 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' else 'DUR: şema sürümü en az 20261018000001 olmalı' end
  union all
  select 3, 'Gereken: location_data', (to_regclass('public.location_data_log') is not null)::text, case when to_regclass('public.location_data_log') is not null then 'TAMAM' else 'DUR: önce location_data uygulanmalı' end
  union all
  select 4, 'Bu paket uygulanmış mı', (to_regclass('public.neighborhood_points_log') is not null)::text, case when to_regclass('public.neighborhood_points_log') is not null then 'BİLGİ: zaten uygulanmış; 03 zararsız' else 'TAMAM: uygulanmamış' end
  union all
  select 5, '12 mahalle: beklenen noktada / boşaltılmış / farklı / kayıt yok', concat_ws(' / ', (select count(*) from hedef where durum = 'dolu'), (select count(*) from hedef where durum = 'boş'), (select count(*) from hedef where durum = 'farklı'), (select count(*) from hedef where durum = 'yok')), case when (select count(*) from hedef where durum = 'farklı') + (select count(*) from hedef where durum = 'yok') > 0 then 'DUR: beklenmeyen kayıt: ' || (select string_agg(ilce || '/' || slug, ', ' order by ilce, slug) from hedef where durum in ('farklı', 'yok')) else 'TAMAM' end
  union all
  select 6, 'Toplam mahalle / noktalı mahalle', concat_ws(' / ', (select count(*) from public.neighborhoods), (select count(latitude) from public.neighborhoods)), 'BİLGİ'
  union all
  select 7, 'Noktası boşalınca haritanın düşeceği ilçe merkezi', (select count(*) from public.districts d join public.cities c on c.id = d.city_id and c.slug = 'ankara' where d.slug in ('etimesgut', 'sincan') and d.latitude is not null and d.longitude is not null)::text, case when (select count(*) from public.districts d join public.cities c on c.id = d.city_id and c.slug = 'ankara' where d.slug in ('etimesgut', 'sincan') and d.latitude is not null and d.longitude is not null) = 2 then 'TAMAM' else 'DUR: ilçe merkezi eksik' end
  union all
  select 8, 'Bu mahallelerdeki ilan: toplam / yayında', concat_ws(' / ', (select count(*) from public.properties p join hedef h on h.id = p.neighborhood_id where p.deleted_at is null), (select count(*) from public.properties p join hedef h on h.id = p.neighborhood_id where p.deleted_at is null and p.status = 'published')), 'BİLGİ: ilan kaydı değişmez'
  union all
  select 9, 'Bunlardan sitede mahalle noktasında gösterilen', (select count(*) from public.properties p join hedef h on h.id = p.neighborhood_id
           where p.deleted_at is null and p.location_precision = 'neighborhood' and p.public_latitude is not null
             and md5(p.public_latitude::text || ',' || p.public_longitude::text) = (select b.ozet from beklenen b where b.ilce = h.ilce and b.slug = h.slug))::text, 'BİLGİ: ilanın kayıtlı yayın noktası değişmez; README, Bilinen sınır'
  union all
  select 10, 'Bu mahallelere bağlı müşteri ölçütü / bölge sayfası', concat_ws(' / ', (select count(*) from public.search_criteria_locations s join hedef h on h.id = s.neighborhood_id), (select count(*) from public.region_pages r join hedef h on h.id = r.neighborhood_id)), 'BİLGİ: değişmez'
) kontrol
order by sira;
