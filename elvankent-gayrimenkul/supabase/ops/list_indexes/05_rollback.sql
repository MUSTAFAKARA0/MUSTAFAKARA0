-- =============================================================================
-- Liste ve toplam indeksleri (supabase/pending/20270614000009_list_indexes.sql, LX) — 5/5 GERİ DÖNÜŞ (20270614000009_list_indexes.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı. Yalnızca onayla.
-- Altı indeks kaldırılır; hiçbir veri silinmez, hiçbir ekran bozulmaz: listeler yeniden eski (yavaş) yolla çalışır.
-- DROP INDEX tabloyu çok kısa süre tam kilitler (okuma dahil); lock_timeout 3 sn.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

drop index if exists public.properties_org_updated_idx;
drop index if exists public.properties_org_published_idx;
drop index if exists public.properties_org_price_idx;
drop index if exists public.properties_org_price_desc_idx;
drop index if exists public.media_assets_org_bytes_idx;
drop index if exists public.audit_logs_created_idx;

commit;
