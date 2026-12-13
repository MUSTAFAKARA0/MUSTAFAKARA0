-- =============================================================================
-- Müşteri devri tek işlemde — 5/5 GERİ DÖNÜŞ (20270201000001_customer_assign.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı. Yalnız fonksiyon kaldırılır; HİÇBİR VERİ silinmez. Uygulama fonksiyon
-- yokken önceki üç adımlı yola döner (eski davranış; tek işlem güvencesi olmaz).
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

drop function if exists public.crm_assign_customer(uuid, uuid, uuid);

notify pgrst, 'reload schema';
commit;
