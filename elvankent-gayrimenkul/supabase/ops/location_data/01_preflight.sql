-- =============================================================================
-- Konum verisi (supabase/pending/20270616000001_location_data.sql, KV) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Geri dönüş (05) sonrası çıktı birebir aynı olmalı. Yalnız sayı yazar; ilan, adres, kişi yazmaz.
-- =============================================================================
with
eski (slug, lat, lng) as (values
  ('elvankent', 39.948000, 32.624000),
  ('eryaman', 39.978000, 32.640000),
  ('baglica', 39.900000, 32.629000),
  ('topcu', 39.956000, 32.666000),
  ('piyade', 39.951000, 32.680000),
  ('suvari', 39.962000, 32.656000),
  ('sehit-osman-avci', 39.969000, 32.630000),
  ('yesilova', 39.952000, 32.640000),
  ('alsancak', 39.960000, 32.690000),
  ('atakent', 39.967000, 32.688000),
  ('ahimesut', 39.953000, 32.663000),
  ('tunahan', 39.974000, 32.675000),
  ('guzelkent', 39.961000, 32.642000),
  ('yapracik', 39.933000, 32.595000),
  ('goksu', 39.979000, 32.610000)
),
bulunan as (
  select e.slug, m.id, (m.latitude, m.longitude) is not distinct from (e.lat, e.lng) as ayni
    from eski e left join (select n.id, n.slug, n.latitude, n.longitude from public.neighborhoods n join public.districts d on d.id = n.district_id join public.cities c on c.id = d.city_id and c.slug = 'ankara' where d.slug = 'etimesgut') m on m.slug = e.slug
)
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO işareti var' else 'İşaret yok' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu?' as durum
  union all
  select 2, 'Şema sürümü — karay_schema_version()', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         case when to_regprocedure('public.karay_schema_version()') is null or (case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end) < '20261018000001'
              then 'DUR: şema sürümü eski' else 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' end
  union all
  select 3, 'KV uygulanmış mı', (to_regclass('public.location_data_log') is not null)::text, case when (to_regclass('public.location_data_log') is not null) then 'BİLGİ: zaten uygulanmış; 03 yeniden çalışırsa bir şey eklemez' else 'TAMAM: uygulanmamış' end
  union all
  select 4, 'Ankara, Etimesgut ve Sincan kayıtlı', (select count(*) from public.districts d join public.cities c on c.id = d.city_id and c.slug = 'ankara' where d.slug in ('etimesgut', 'sincan'))::text, case when (select count(*) from public.districts d join public.cities c on c.id = d.city_id and c.slug = 'ankara' where d.slug in ('etimesgut', 'sincan')) = 2 then 'TAMAM' else 'DUR: temel konum kaydı eksik' end
  union all
  select 5, 'İlk kurulumdaki 15 Etimesgut mahallesinden bulunan', (select count(id) from bulunan)::text,
         case when (select count(id) from bulunan) = 15 then 'TAMAM' else 'DUR: beklenen 15 kaydın hepsi yok' end
  union all
  select 6, 'Bunlardan noktası ilk kurulumdakinden farklı olan', (select count(*) from bulunan where id is not null and not ayni)::text,
         case when (to_regclass('public.location_data_log') is not null) then 'BİLGİ: uygulanmış' when exists (select 1 from bulunan where id is not null and not ayni) then 'DUR: nokta elle değiştirilmiş; önce neden değiştiğine bakın' else 'TAMAM' end
  union all
  select 7, 'İl / ilçe / mahalle sayısı', (select count(*) from public.cities)::text || ' / ' || (select count(*) from public.districts)::text || ' / ' || (select count(*) from public.neighborhoods)::text, 'BİLGİ'
  union all
  select 8, 'Etimesgut ve Sincan''da listede olmayan mahalle', (select count(*) from public.neighborhoods n join public.districts d on d.id = n.district_id join public.cities c on c.id = d.city_id and c.slug = 'ankara' where d.slug in ('etimesgut', 'sincan') and d.slug || '/' || n.slug <> all (array[
    'etimesgut/30-agustos', 'etimesgut/ahimesut', 'etimesgut/alsancak', 'etimesgut/altay', 'etimesgut/atakent', 
    'etimesgut/atayurt', 'etimesgut/ayyildiz', 'etimesgut/asagi-yurtcu', 'etimesgut/bahcekapi', 'etimesgut/balikuyumcu', 
    'etimesgut/baglica', 'etimesgut/devlet', 'etimesgut/elvan', 'etimesgut/elvankent', 'etimesgut/erler', 'etimesgut/eryaman', 
    'etimesgut/etiler', 'etimesgut/fatih-sultan', 'etimesgut/fevziye', 'etimesgut/goksu', 'etimesgut/guzelkent', 
    'etimesgut/kazim-karabekir', 'etimesgut/orhun', 'etimesgut/oguzlar', 'etimesgut/piyade', 'etimesgut/suvari', 
    'etimesgut/topcu', 'etimesgut/tunahan', 'etimesgut/turkuaz', 'etimesgut/yapracik', 'etimesgut/yavuz-selim', 
    'etimesgut/yeni-baglica', 'etimesgut/yesilova', 'etimesgut/yukari-yurtcu', 'etimesgut/istasyon', 
    'etimesgut/sehit-osman-avci', 'etimesgut/sehitali', 'etimesgut/seker', 'etimesgut/seyhsamil', 'sincan/29-ekim', 
    'sincan/adalet', 'sincan/ahi-evran', 'sincan/akcaoren', 'sincan/aksemsettin', 'sincan/alagoz', 'sincan/alci', 
    'sincan/anayurt', 'sincan/andicen', 'sincan/ataturk', 'sincan/baci', 'sincan/beyobasi', 'sincan/cumhuriyet', 
    'sincan/erkeksu', 'sincan/ertugrul-gazi', 'sincan/esenler', 'sincan/fatih', 'sincan/fevzi-cakmak', 'sincan/gazi', 
    'sincan/gaziosmanpasa', 'sincan/girmec', 'sincan/gokcek', 'sincan/hisarlikaya', 'sincan/hurriyet', 'sincan/kesiktas', 
    'sincan/malazgirt', 'sincan/malikoy', 'sincan/maresal-cakmak', 'sincan/menderes', 'sincan/mevlana', 'sincan/mustafa-kemal', 
    'sincan/mulk', 'sincan/osmaniye', 'sincan/osmanli', 'sincan/plevne', 'sincan/polatlar', 'sincan/pinarbasi', 
    'sincan/saraycik', 'sincan/selcuklu', 'sincan/tandogan', 'sincan/tatlar', 'sincan/torekent', 'sincan/turkobasi', 
    'sincan/ulubatli-hasan', 'sincan/yenicimsit', 'sincan/yenihisar', 'sincan/yenikayi', 'sincan/yenipecenek', 
    'sincan/yunus-emre', 'sincan/cicektepe', 'sincan/cokoren', 'sincan/coglu', 'sincan/ucret', 'sincan/ilyakut', 
    'sincan/incirlik', 'sincan/istasyon', 'sincan/istiklal']))::text,
         case when (to_regclass('public.location_data_log') is not null) then 'BİLGİ: uygulanmış' when (select count(*) from public.neighborhoods n join public.districts d on d.id = n.district_id join public.cities c on c.id = d.city_id and c.slug = 'ankara' where d.slug in ('etimesgut', 'sincan') and d.slug || '/' || n.slug <> all (array[
    'etimesgut/30-agustos', 'etimesgut/ahimesut', 'etimesgut/alsancak', 'etimesgut/altay', 'etimesgut/atakent', 
    'etimesgut/atayurt', 'etimesgut/ayyildiz', 'etimesgut/asagi-yurtcu', 'etimesgut/bahcekapi', 'etimesgut/balikuyumcu', 
    'etimesgut/baglica', 'etimesgut/devlet', 'etimesgut/elvan', 'etimesgut/elvankent', 'etimesgut/erler', 'etimesgut/eryaman', 
    'etimesgut/etiler', 'etimesgut/fatih-sultan', 'etimesgut/fevziye', 'etimesgut/goksu', 'etimesgut/guzelkent', 
    'etimesgut/kazim-karabekir', 'etimesgut/orhun', 'etimesgut/oguzlar', 'etimesgut/piyade', 'etimesgut/suvari', 
    'etimesgut/topcu', 'etimesgut/tunahan', 'etimesgut/turkuaz', 'etimesgut/yapracik', 'etimesgut/yavuz-selim', 
    'etimesgut/yeni-baglica', 'etimesgut/yesilova', 'etimesgut/yukari-yurtcu', 'etimesgut/istasyon', 
    'etimesgut/sehit-osman-avci', 'etimesgut/sehitali', 'etimesgut/seker', 'etimesgut/seyhsamil', 'sincan/29-ekim', 
    'sincan/adalet', 'sincan/ahi-evran', 'sincan/akcaoren', 'sincan/aksemsettin', 'sincan/alagoz', 'sincan/alci', 
    'sincan/anayurt', 'sincan/andicen', 'sincan/ataturk', 'sincan/baci', 'sincan/beyobasi', 'sincan/cumhuriyet', 
    'sincan/erkeksu', 'sincan/ertugrul-gazi', 'sincan/esenler', 'sincan/fatih', 'sincan/fevzi-cakmak', 'sincan/gazi', 
    'sincan/gaziosmanpasa', 'sincan/girmec', 'sincan/gokcek', 'sincan/hisarlikaya', 'sincan/hurriyet', 'sincan/kesiktas', 
    'sincan/malazgirt', 'sincan/malikoy', 'sincan/maresal-cakmak', 'sincan/menderes', 'sincan/mevlana', 'sincan/mustafa-kemal', 
    'sincan/mulk', 'sincan/osmaniye', 'sincan/osmanli', 'sincan/plevne', 'sincan/polatlar', 'sincan/pinarbasi', 
    'sincan/saraycik', 'sincan/selcuklu', 'sincan/tandogan', 'sincan/tatlar', 'sincan/torekent', 'sincan/turkobasi', 
    'sincan/ulubatli-hasan', 'sincan/yenicimsit', 'sincan/yenihisar', 'sincan/yenikayi', 'sincan/yenipecenek', 
    'sincan/yunus-emre', 'sincan/cicektepe', 'sincan/cokoren', 'sincan/coglu', 'sincan/ucret', 'sincan/ilyakut', 
    'sincan/incirlik', 'sincan/istasyon', 'sincan/istiklal'])) > 0 then 'DUR: listede olmayan mahalle var; yinelenen ad oluşabilir' else 'TAMAM' end
  union all
  select 9, 'Listede olmayan ya da kodu farklı il', (select count(*) from public.cities where slug || coalesce(code, 'yok') <> all (array[
    'adana01', 'adiyaman02', 'afyonkarahisar03', 'agri04', 'amasya05', 'ankara06', 'antalya07', 'artvin08', 'aydin09', 
    'balikesir10', 'bilecik11', 'bingol12', 'bitlis13', 'bolu14', 'burdur15', 'bursa16', 'canakkale17', 'cankiri18', 'corum19', 
    'denizli20', 'diyarbakir21', 'edirne22', 'elazig23', 'erzincan24', 'erzurum25', 'eskisehir26', 'gaziantep27', 'giresun28', 
    'gumushane29', 'hakkari30', 'hatay31', 'isparta32', 'mersin33', 'istanbul34', 'izmir35', 'kars36', 'kastamonu37', 
    'kayseri38', 'kirklareli39', 'kirsehir40', 'kocaeli41', 'konya42', 'kutahya43', 'malatya44', 'manisa45', 'kahramanmaras46', 
    'mardin47', 'mugla48', 'mus49', 'nevsehir50', 'nigde51', 'ordu52', 'rize53', 'sakarya54', 'samsun55', 'siirt56', 'sinop57', 
    'sivas58', 'tekirdag59', 'tokat60', 'trabzon61', 'tunceli62', 'sanliurfa63', 'usak64', 'van65', 'yozgat66', 'zonguldak67', 
    'aksaray68', 'bayburt69', 'karaman70', 'kirikkale71', 'batman72', 'sirnak73', 'bartin74', 'ardahan75', 'igdir76', 
    'yalova77', 'karabuk78', 'kilis79', 'osmaniye80', 'duzce81']))::text,
         case when (to_regclass('public.location_data_log') is not null) then 'BİLGİ: uygulanmış' when (select count(*) from public.cities where slug || coalesce(code, 'yok') <> all (array[
    'adana01', 'adiyaman02', 'afyonkarahisar03', 'agri04', 'amasya05', 'ankara06', 'antalya07', 'artvin08', 'aydin09', 
    'balikesir10', 'bilecik11', 'bingol12', 'bitlis13', 'bolu14', 'burdur15', 'bursa16', 'canakkale17', 'cankiri18', 'corum19', 
    'denizli20', 'diyarbakir21', 'edirne22', 'elazig23', 'erzincan24', 'erzurum25', 'eskisehir26', 'gaziantep27', 'giresun28', 
    'gumushane29', 'hakkari30', 'hatay31', 'isparta32', 'mersin33', 'istanbul34', 'izmir35', 'kars36', 'kastamonu37', 
    'kayseri38', 'kirklareli39', 'kirsehir40', 'kocaeli41', 'konya42', 'kutahya43', 'malatya44', 'manisa45', 'kahramanmaras46', 
    'mardin47', 'mugla48', 'mus49', 'nevsehir50', 'nigde51', 'ordu52', 'rize53', 'sakarya54', 'samsun55', 'siirt56', 'sinop57', 
    'sivas58', 'tekirdag59', 'tokat60', 'trabzon61', 'tunceli62', 'sanliurfa63', 'usak64', 'van65', 'yozgat66', 'zonguldak67', 
    'aksaray68', 'bayburt69', 'karaman70', 'kirikkale71', 'batman72', 'sirnak73', 'bartin74', 'ardahan75', 'igdir76', 
    'yalova77', 'karabuk78', 'kilis79', 'osmaniye80', 'duzce81'])) > 0 then 'DUR: ad ve kod çakışmasına bakın' else 'TAMAM' end
  union all
  select 10, 'Sitedeki noktası tazelenecek ilan (yalnız mahalle bölgesi gösterilen, Etimesgut / Sincan)',
         (select count(*) from public.properties p join public.property_locations l on l.property_id = p.id join public.districts d on d.id = p.district_id
           where p.location_precision = 'neighborhood' and p.deleted_at is null and d.slug in ('etimesgut', 'sincan'))::text, 'BİLGİ: en çok bu kadar'
  union all
  select 11, 'Ankara''da listede olmayan ilçe', (select count(*) from public.districts d join public.cities c on c.id = d.city_id and c.slug = 'ankara' where d.slug <> all (array[
    'akyurt', 'altindag', 'ayas', 'bala', 'beypazari', 'camlidere', 'cankaya', 'cubuk', 'elmadag', 'etimesgut', 'evren', 
    'golbasi', 'gudul', 'haymana', 'kahramankazan', 'kalecik', 'kecioren', 'kizilcahamam', 'mamak', 'nallihan', 'polatli', 
    'pursaklar', 'sereflikochisar', 'sincan', 'yenimahalle']))::text, case when (select count(*) from public.districts d join public.cities c on c.id = d.city_id and c.slug = 'ankara' where d.slug <> all (array[
    'akyurt', 'altindag', 'ayas', 'bala', 'beypazari', 'camlidere', 'cankaya', 'cubuk', 'elmadag', 'etimesgut', 'evren', 
    'golbasi', 'gudul', 'haymana', 'kahramankazan', 'kalecik', 'kecioren', 'kizilcahamam', 'mamak', 'nallihan', 'polatli', 
    'pursaklar', 'sereflikochisar', 'sincan', 'yenimahalle'])) > 0 then 'DUR: farklı yazımla eklenmiş ilçe olabilir' else 'TAMAM' end
) kontroller
order by sira;
