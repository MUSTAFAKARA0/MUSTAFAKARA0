-- =============================================================================
-- Ekip yönetimi: yönetici başka yöneticiyi yönetemez — 5/5 GERİ DÖNÜŞ (20270315000001_member_admin_guard.sql'i geri alır)
--
-- Tetikleyici ve fonksiyon kaldırılır: yönetici yeniden başka bir yöneticinin rolünü / durumunu değiştirebilir ve onu
-- ofisten çıkarabilir (G-3 açığı YENİDEN oluşur). Hiçbir veri silinmez.
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

drop trigger if exists organization_members_admin_guard on public.organization_members;
drop function if exists public.organization_members_admin_guard();

notify pgrst, 'reload schema';
commit;
