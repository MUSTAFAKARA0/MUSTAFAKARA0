-- =============================================================================
-- KARAYS Match çekirdeği — 5/5 GERİ DÖNÜŞ (20270208000001_match_core.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı. Yalnız okuma fonksiyonları kaldırılır; HİÇBİR VERİ silinmez (P3-1 tablo
-- eklemez). Uygulama fonksiyon yokken eşleştirme bölümlerinde "güncelleme uygulandığında" bilgisini gösterir.
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

drop function if exists public.crm_match_for_property(uuid, boolean);
drop function if exists public.crm_match_for_criteria(uuid, boolean);
drop function if exists public._crm_match_gate(uuid);
drop function if exists public._crm_match_pairs(uuid, uuid, uuid);

notify pgrst, 'reload schema';
commit;
