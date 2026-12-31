-- =============================================================================
-- Aidat ve depozitonun para birimi — 5/5 GERİ DÖNÜŞ (20270623000001_fee_currency.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). ₺ dışında yazılmış tutar varsa DURUR: sütun silinince tutar ₺ görünürdü.
-- Yeni uygulama kodu geri alınmaz: sütun yokken para birimi seçimi çıkmaz, tutarlar ₺ yazılır.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
declare n bigint := 0;
begin
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('dues_currency', 'deposit_currency')) = 2 then
    lock table public.properties in access exclusive mode;
    execute 'select count(*) from public.properties where (dues is not null and dues_currency <> ''TRY'') or (deposit is not null and deposit_currency <> ''TRY'')' into n;
  end if;
  if n > 0 then
    raise exception 'DUR: % ilanda ₺ dışında aidat ya da depozito var; geri dönüşten sonra ₺ görünürdü', n;
  end if;
end
$koruma$;

alter table public.properties drop column if exists dues_currency, drop column if exists deposit_currency;
notify pgrst, 'reload schema';

do $kontrol$
begin
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('dues_currency', 'deposit_currency')) <> 0 then
    raise exception 'KONTROL: sütun kaldı; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
