-- =============================================================================
-- Denemede paket değişikliği (TP) — 5/5 GERİ DÖNÜŞ (20270614000007_trial_plan_change.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). Yalnız fonksiyonu kaldırır; VERİ KALDIRMAZ: yapılmış paket
-- değişiklikleri ve denetim kayıtları kalır. Geri dönüşten sonra konsol, denemedeki ofiste paket değişikliğini kapalı gösterir.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

drop function if exists public.platform_change_trial_plan(uuid, text, text, timestamptz);
notify pgrst, 'reload schema';

do $kontrol$
begin
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_change_trial_plan') then
    raise exception 'KONTROL: platform_change_trial_plan kaldı; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
