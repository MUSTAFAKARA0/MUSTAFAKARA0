-- =============================================================================
-- Konsolda "gerçek ofis" işareti (supabase/pending/20270627000001_real_office_console.sql, GO) — 5/5 GERİ DÖNÜŞ
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). Yalnız fonksiyonu kaldırır: konsoldaki düğme gizlenir.
-- Konulmuş işaretler yerinde kalır ve şeridi kapatmayı sürdürür; istenmiyorsa 05'ten ÖNCE konsoldan geri alınır.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

drop function if exists public.platform_set_real_office(uuid, text, boolean);
notify pgrst, 'reload schema';

do $kontrol$
begin
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_set_real_office') then
    raise exception 'KONTROL: fonksiyon kaldı; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
