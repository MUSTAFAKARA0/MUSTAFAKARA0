-- =============================================================================
-- KVKK veri azaltma — 5/5 GERİ DÖNÜŞ (20270614000005_privacy_minimize.sql'i geri alır)
--
-- İki tetikleyici ve fonksiyon kaldırılır: yeni form olayları yeniden sabit IP özeti, yeni denetim kayıtları yeniden tam
-- e-posta taşır. 03'ün sildiği özetler ve maskeli yazılmış etiketler GERİ GELMEZ. Veri durağı gerekmez.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

drop trigger if exists property_events_contact_hash_drop on public.property_events;
drop function if exists public.property_events_contact_hash_drop();
drop trigger if exists audit_logs_email_mask on public.audit_logs;
drop function if exists public.audit_logs_email_mask();

commit;
