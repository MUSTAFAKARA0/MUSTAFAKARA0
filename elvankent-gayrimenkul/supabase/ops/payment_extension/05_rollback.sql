-- =============================================================================
-- Elle dönem uzatma (P6-2, PX) — 5/5 GERİ DÖNÜŞ (20270607000001_payment_manual_extension.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). Yalnız fonksiyonu kaldırır; VERİ KALDIRMAZ: daha önce
-- yazılmış elle olaylar (subscription_payment_events, 'manual-ext-…'), KARAYS notları ve denetim kayıtları yerinde kalır,
-- uygulanmış dönem sonları geri alınmaz. Bu yüzden veri durağı yoktur.
-- SIRA: PP (payment_provider/05) geri alınacaksa ÖNCE bu betik çalışır (PX, PP'nin olay uygulama fonksiyonunu çağırır).
--       extension_type uygulanmışsa ondan SONRA (kurulu olduğu sürece bu betik DURUR).
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
begin
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_extend_subscription_typed') then
    raise exception 'DUR: önce extension_type geri alınır (uzatmanın türünü yazan fonksiyon bu fonksiyonu çağırır)';
  end if;
end
$koruma$;

drop function if exists public.platform_extend_subscription(uuid, timestamptz, text);
notify pgrst, 'reload schema';

do $kontrol$
begin
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_extend_subscription')
     or to_regprocedure('public.platform_apply_payment_event(text,text,public.payment_event_kind,timestamptz,text,uuid,timestamptz,numeric,public.currency_code,text)') is null then
    raise exception 'KONTROL: platform_extend_subscription kaldı ya da PP olay uygulama fonksiyonu kayboldu; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
