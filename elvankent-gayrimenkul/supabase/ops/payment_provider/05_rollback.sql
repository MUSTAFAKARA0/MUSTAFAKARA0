-- =============================================================================
-- Ödeme sağlayıcısı çekirdeği (P6-1, PP) — 5/5 GERİ DÖNÜŞ (20270419000001_payment_provider.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). Kaldırılan sütun ve tablolar veri taşır; şu durumlardan
-- BİRİ varsa betik DURUR ve hiçbir şeyi kaldırmaz (önce dışa aktarın, sahiple karar verin):
--   * türlü ödeme olayı (kind dolu) — manual dahil: olay türü / zamanı / gövde özeti sessizce silinmez (D-7)
--   * eşleşmeyen olay kaydı (payment_unmatched_events)
--   * sağlayıcıya bağlı abonelik (billing_provider <> 'manual' ya da sağlayıcı referansı dolu)
--   * fatura profili (org_billing_profiles) ya da plan eşlemesi (plan_provider_refs) satırı
--   * çevrimiçi ödeme AÇIK (accept_online_payments = true): önce kapatın
-- Zorla geçiş YOKTUR. Mevcut abonelik ve L ödeme olayı satırları silinmez (yalnız PP sütunları kalkar).
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
declare n bigint;
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings' and column_name = 'accept_online_payments') then
    execute 'select count(*) from public.platform_settings where accept_online_payments' into n;
    if n > 0 then
      raise exception 'DUR: çevrimiçi ödeme açık (accept_online_payments = true) — önce kapatın';
    end if;
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'subscription_payment_events' and column_name = 'kind') then
    execute 'select count(*) from public.subscription_payment_events where kind is not null' into n;
    if n > 0 then
      raise exception 'DUR: türlü ödeme olayı kaydı var (manual dahil) — geri dönüş olay türü ve zamanını siler (README)';
    end if;
  end if;
  if to_regclass('public.payment_unmatched_events') is not null then
    execute 'select count(*) from public.payment_unmatched_events' into n;
    if n > 0 then
      raise exception 'DUR: eşleşmeyen ödeme olayı kaydı var — geri dönüş bu kayıtları siler (README)';
    end if;
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'subscriptions' and column_name = 'billing_provider') then
    execute 'select count(*) from public.subscriptions where billing_provider <> ''manual'' or provider_subscription_ref is not null or provider_customer_ref is not null' into n;
    if n > 0 then
      raise exception 'DUR: sağlayıcıya bağlı abonelik var — geri dönüş sağlayıcı referanslarını siler (README)';
    end if;
  end if;
  if to_regclass('public.org_billing_profiles') is not null then
    execute 'select count(*) from public.org_billing_profiles' into n;
    if n > 0 then
      raise exception 'DUR: fatura profili kaydı var — geri dönüş fatura bilgisini siler (README)';
    end if;
  end if;
  if to_regclass('public.plan_provider_refs') is not null then
    execute 'select count(*) from public.plan_provider_refs' into n;
    if n > 0 then
      raise exception 'DUR: plan eşlemesi kaydı var — geri dönüş sağlayıcı plan kimliklerini siler (README)';
    end if;
  end if;
end
$koruma$;

drop trigger if exists platform_settings_online_payments_truncate_guard on public.platform_settings;
drop trigger if exists platform_settings_online_payments_guard on public.platform_settings;
drop function if exists public.platform_settings_online_payments_guard();
drop function if exists public.platform_apply_payment_event(text, text, public.payment_event_kind, timestamptz, text, uuid, timestamptz, numeric, public.currency_code, text);
drop table if exists public.payment_unmatched_events;
drop table if exists public.plan_provider_refs;
drop table if exists public.org_billing_profiles;
drop function if exists public.org_billing_profiles_audit();
drop function if exists public.org_billing_profiles_stamp();
drop index if exists public.subscription_payment_events_sub_kind_idx;
alter table public.subscription_payment_events drop constraint if exists subscription_payment_events_kind_status_check;
alter table public.subscription_payment_events drop column if exists payload_sha256;
alter table public.subscription_payment_events drop column if exists occurred_at;
alter table public.subscription_payment_events drop column if exists kind;
drop type if exists public.payment_event_kind;
drop index if exists public.subscriptions_provider_ref_key;
alter table public.subscriptions drop constraint if exists subscriptions_manual_without_refs_check;
alter table public.subscriptions drop column if exists billing_period;
alter table public.subscriptions drop column if exists provider_subscription_ref;
alter table public.subscriptions drop column if exists provider_customer_ref;
alter table public.subscriptions drop column if exists billing_provider;
alter table public.platform_settings drop column if exists accept_online_payments;
notify pgrst, 'reload schema';

do $kontrol$
begin
  if to_regclass('public.org_billing_profiles') is not null or to_regclass('public.plan_provider_refs') is not null
     or to_regclass('public.payment_unmatched_events') is not null
     or to_regtype('public.payment_event_kind') is not null
     or exists (select 1 from pg_trigger where tgname in ('platform_settings_online_payments_guard', 'platform_settings_online_payments_truncate_guard') and not tgisinternal)
     or exists (select 1 from information_schema.columns where table_schema = 'public'
                  and ((table_name = 'subscriptions' and column_name in ('billing_provider', 'provider_customer_ref', 'provider_subscription_ref', 'billing_period'))
                    or (table_name = 'subscription_payment_events' and column_name in ('kind', 'occurred_at', 'payload_sha256'))
                    or (table_name = 'platform_settings' and column_name = 'accept_online_payments')))
     or to_regprocedure('public.platform_record_payment_event(uuid,text,text,public.payment_event_status,timestamptz,numeric,public.currency_code)') is null then
    raise exception 'KONTROL: PP nesnesi kaldı ya da L fonksiyonu kayboldu; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
