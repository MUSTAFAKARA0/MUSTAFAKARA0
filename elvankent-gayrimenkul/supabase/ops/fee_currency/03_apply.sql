-- =============================================================================
-- Aidat ve depozitonun para birimi — 3/5 UYGULAMA: supabase/pending/20270623000001_fee_currency.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Sabit varsayılanlı sütun tabloyu yeniden yazmaz; kısa kilit, lock_timeout 3 sn. Var olan tutarlar değişmez. Tekrar çalıştırılabilir.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 03_apply.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
declare surum text;
begin
  if to_regprocedure('public.karay_schema_version()') is null then
    raise exception 'DUR: karay_schema_version() yok (önceki migration''lar eksik)';
  end if;
  execute 'select public.karay_schema_version()' into surum;
  if surum is null or surum < '20261018000001' then
    raise exception 'DUR: şema sürümü % — en az 20261018000001 gerekir', surum;
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('dues', 'deposit', 'currency')) <> 3 or to_regtype('public.currency_code') is null then
    raise exception 'DUR: önceki migration''lar eksik (01''in 3. satırı)';
  end if;
  if not ((select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('dues_currency', 'deposit_currency')) = 0 or ((select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('dues_currency', 'deposit_currency')) = 2 and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('dues_currency', 'deposit_currency') and udt_schema = 'public' and udt_name = 'currency_code' and is_nullable = 'NO' and column_default like '''TRY''::%') = 2)) then
    raise exception 'DUR: sütunlar eksik ya da başka türde — elle incele (01''in 4. satırı)';
  end if;
end
$koruma$;

-- ---- 20270623000001_fee_currency ------------------------------------------------
alter table public.properties
  add column if not exists dues_currency public.currency_code not null default 'TRY',
  add column if not exists deposit_currency public.currency_code not null default 'TRY';
comment on column public.properties.dues_currency is 'Aidatın para birimi. İlanın fiyatından ayrı seçilir; seçilmemişse TRY.';
comment on column public.properties.deposit_currency is 'Depozitonun para birimi. İlanın fiyatından ayrı seçilir; seçilmemişse TRY.';

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('dues_currency', 'deposit_currency') and udt_schema = 'public' and udt_name = 'currency_code' and is_nullable = 'NO' and column_default like '''TRY''::%') <> 2 then
    raise exception 'KONTROL: iki sütun beklenen hâlde değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
