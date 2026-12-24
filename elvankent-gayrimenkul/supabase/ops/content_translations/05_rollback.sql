-- =============================================================================
-- Ofis içeriğinin İngilizcesi (CT) — 5/5 GERİ DÖNÜŞ (20270617000001_content_translations.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı. Yalnızca onayla. Kayıtlı çeviri varsa DURUR (sessiz veri kaybı yok):
-- önce 02 çıktısı saklanır, sonra çeviriler bilerek silinir (README).
-- Uygulama kodu geri alınmak zorunda değildir: tablo yoksa site ve panel bugünkü gibi çalışır.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
declare n bigint := 0;
begin
  if to_regclass('public.content_translations') is not null then
    lock table public.content_translations in access exclusive mode;
    execute 'select count(*) from public.content_translations' into n;
  end if;
  if n > 0 then
    raise exception 'DUR: kayıtlı çeviri var (%) — geri dönüş onları siler (README)', n;
  end if;
end
$koruma$;

drop table if exists public.content_translations;
drop function if exists public.content_translations_before_write();
notify pgrst, 'reload schema';

do $kontrol$
begin
  if to_regclass('public.content_translations') is not null or to_regprocedure('public.content_translations_before_write()') is not null then
    raise exception 'KONTROL: nesne kaldı; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
