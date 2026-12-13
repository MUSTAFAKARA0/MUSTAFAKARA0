-- =============================================================================
-- CRM analitik — 5/5 GERİ DÖNÜŞ (20270115000002_crm_analytics.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı. Yalnız okuma fonksiyonları kaldırılır; HİÇBİR VERİ silinmez.
-- Etkinlik güvenliğine (activity_integrity) DOKUNMAZ: analitiği geri almak açığı yeniden açmaz.
-- ÖNCE uygulamayı P2-E öncesi sürüme döndürün (yeni kod fonksiyon yokken "güncelleme uygulandığında" kartı gösterir).
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

drop function if exists public.crm_analytics_agents(uuid, date, date, timestamptz);
drop function if exists public.crm_analytics(uuid, date, date, timestamptz, text);
drop function if exists public._crm_an_integrity_since();
drop function if exists public._crm_an_closing(uuid, timestamptz, timestamptz);
drop function if exists public._crm_an_window(uuid, date, date, timestamptz, text);
drop function if exists public._crm_an_ratio(bigint, bigint);
drop function if exists public._crm_an_stat(double precision[]);

notify pgrst, 'reload schema';
commit;
