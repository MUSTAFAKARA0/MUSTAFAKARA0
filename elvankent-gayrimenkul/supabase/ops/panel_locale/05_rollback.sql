-- =============================================================================
-- Panel dili (PD) — 5/5 GERİ DÖNÜŞ (20270617000002_panel_locale.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı. Yalnızca onayla. Kayıtlı dil seçimleri silinir: önce 02 çıktısı saklanır.
-- Uygulama kodu geri alınmak zorunda değildir: sütun yokken seçim çerezde kalır, panel bugünkü gibi çalışır.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

alter table public.profiles drop column if exists panel_locale;
notify pgrst, 'reload schema';

do $kontrol$
begin
  if (select a.attnum from pg_attribute a where a.attrelid = to_regclass('public.profiles') and a.attname = 'panel_locale' and not a.attisdropped) is not null
     or exists (select 1 from pg_constraint c where c.conrelid = to_regclass('public.profiles') and c.conname = 'profiles_panel_locale') then
    raise exception 'KONTROL: sütun kaldı; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
