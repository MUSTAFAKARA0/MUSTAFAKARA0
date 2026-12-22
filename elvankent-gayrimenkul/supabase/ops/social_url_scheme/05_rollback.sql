-- =============================================================================
-- Sosyal bağlantı şeması: yalnız http(s) (supabase/pending/20270614000001_social_url_scheme.sql, SU) — M-01 — 5/5 GERİ DÖNÜŞ (20270614000001_social_url_scheme.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı. Yalnızca onayla.
-- Tetikleyici ve fonksiyon kaldırılır: sosyal bağlantı sütunlarına yeniden her şema yazılabilir (M-01 veritabanı kuralı
-- kalkar; uygulamadaki güvenli bağlantı kuralı src/lib/safe-url.ts sürer). Hiçbir veri silinmez.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

drop trigger if exists organization_settings_social_url_guard on public.organization_settings;
drop function if exists public.organization_settings_social_url_guard();

notify pgrst, 'reload schema';
commit;
