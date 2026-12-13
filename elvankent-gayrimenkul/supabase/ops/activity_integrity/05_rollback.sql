-- =============================================================================
-- Etkinlik kaydı bütünlüğü ve talep devri kaydı — 5/5 GERİ DÖNÜŞ (yalnız DEVİR KAYDI)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı. Etkinlik GÜVENLİK kuralı (a0_activity_integrity) KALDIRILMAZ: geri alma
-- güvenliği gevşetemez. Biriken devir kayıtları SİLİNMEZ (iş geçmişi). Zaman çizelgesi fonksiyonu yerinde kalır (yalnız gösterir).
-- DURUR: analitik (crm_analytics) hâlâ kuruluysa — önce supabase/ops/crm_analytics/05_rollback.sql (ayrı onay).
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
begin
  if exists (select 1 from pg_proc where proname = 'crm_analytics' and pronamespace = 'public'::regnamespace) then
    raise exception 'DUR: önce analitik geri alınmalı (crm_analytics/05_rollback.sql)';
  end if;
end
$koruma$;

drop trigger if exists zz_lead_assignment_log on public.leads;
drop function if exists public.crm_lead_assignment_log();

notify pgrst, 'reload schema';
commit;
