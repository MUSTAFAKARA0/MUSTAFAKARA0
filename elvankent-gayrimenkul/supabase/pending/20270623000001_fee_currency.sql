-- =============================================================================
-- Aidat ve depozitonun para birimi
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya uygulanmaz. Yayına sahibin yazılı onayı ve
-- supabase/ops/fee_currency/ betikleriyle alınır. Öteki bekleyen paketlere dayanmaz.
--
-- Aidat ve depozito ilanın fiyatından ayrı bir para biriminde olabilir (kira dolar, aidat ₺). İki sütun eklenir; ikisi de TRY başlar.
-- Panel bugüne kadar iki tutarı ₺ işaretiyle aldığı için var olan ilanın anlamı değişmez. Yetki ve okuma kuralları değişmez.
--
-- Tekrar çalıştırılabilir.
--
-- GERİ DÖNÜŞ: (05_rollback.sql; ₺ dışında tutar varsa DURUR)
--   alter table public.properties drop column if exists dues_currency, drop column if exists deposit_currency;
-- =============================================================================

alter table public.properties
  add column if not exists dues_currency public.currency_code not null default 'TRY',
  add column if not exists deposit_currency public.currency_code not null default 'TRY';
comment on column public.properties.dues_currency is 'Aidatın para birimi. İlanın fiyatından ayrı seçilir; seçilmemişse TRY.';
comment on column public.properties.deposit_currency is 'Depozitonun para birimi. İlanın fiyatından ayrı seçilir; seçilmemişse TRY.';

notify pgrst, 'reload schema';
