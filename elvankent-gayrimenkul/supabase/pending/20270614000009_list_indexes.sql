-- =============================================================================
-- Liste ve toplam indeksleri (LX)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya uygulanmaz. Yayına sahibin yazılı onayı ve
-- supabase/ops/list_indexes/ betikleriyle alınır. Başka bekleyen dosyaya bağlı değildir.
--
-- Önce: ilan listelerinin sırası (son güncellenen; yayın tarihi, boşlar sonda; fiyat) hiçbir indeksle karşılanmıyordu.
-- Veritabanı ofisin BÜTÜN ilanlarını kapak, fotoğraf sayısı ve konum adlarıyla hazırlayıp sıralıyor, sonra 12–20 satır
-- alıyordu: süre ilan sayısıyla doğru orantılı büyüyordu. Depolama toplamı her fotoğraf satırını tablodan okuyordu; konsolun
-- Kayıtlar sayfası bütün denetim kayıtlarını tarayıp sıralıyordu.
-- Şimdi: sıralama ve toplam indeksten okunur. Ölçüm (yerel, 8.000 ilanlı ofis) README'dedir.
--
-- Neden durum (status) indekste ya da koşulda değil: satır düzeyi güvenlik altında enum karşılaştırması "leakproof" değildir;
-- planlayıcı onu indeks koşulu yapamaz. Parametreli (genel) planda kısmi indeksin status koşulu da kanıtlanamaz. Durum bu
-- yüzden satırda süzülür, sıra korunur. Fiyatın iki yönü ayrı indekstir: iki listede de fiyatı boş olan ilan sondadır.
--
-- Etki: yalnız indeks eklenir; veri, yetki, politika ve fonksiyon DEĞİŞMEZ. İşlem içinde çalıştığı için CONCURRENTLY
-- kullanılamaz: kurulum boyunca properties, media_assets ve audit_logs yazmaları bekler (okuma sürer).
-- Kod sırası serbest. Tekrar çalıştırılabilir.
--
-- GERİ DÖNÜŞ:
--   drop index if exists public.properties_org_updated_idx;
--   drop index if exists public.properties_org_published_idx;
--   drop index if exists public.properties_org_price_idx;
--   drop index if exists public.properties_org_price_desc_idx;
--   drop index if exists public.media_assets_org_bytes_idx;
--   drop index if exists public.audit_logs_created_idx;
-- =============================================================================

-- Ofis sitesi ve panel ilan listeleri: LIMIT sıradan karşılanır, ofisin bütün ilanları hazırlanıp sıralanmaz
create index if not exists properties_org_updated_idx on public.properties (organization_id, updated_at desc, id) where deleted_at is null;
create index if not exists properties_org_published_idx on public.properties (organization_id, published_at desc nulls last, id) where deleted_at is null;
create index if not exists properties_org_price_idx on public.properties (organization_id, price, id) where deleted_at is null;
create index if not exists properties_org_price_desc_idx on public.properties (organization_id, price desc nulls last, id) where deleted_at is null;

-- Depolama toplamı (org_usage, platform_organizations, kota denetimi): yalnız indeks okunur
create index if not exists media_assets_org_bytes_idx on public.media_assets (organization_id) include (byte_size, variants_byte_size);

-- KARAYS konsolu › Kayıtlar: ofis süzgeci olmadan en yeni kayıtlar
create index if not exists audit_logs_created_idx on public.audit_logs (created_at desc, id desc);
