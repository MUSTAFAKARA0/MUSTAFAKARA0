-- =============================================================================
-- Abonelik ve paket hakları — 5/5 GERİ DÖNÜŞ (20261207000001_subscription_entitlements.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). active_org_ids() önce M/20260926000002 tanımına döner,
-- sonra tetikleyiciler, fonksiyonlar, ödeme olayları tablosu ve ayar sütunları kaldırılır. Abonelik ve iş verisi DEĞİŞMEZ.
-- Dikkat: ödeme olayları tablosundaki kayıtlar silinir (geri dönüşten önce gerekirse 02 ile birlikte dışa aktarın).
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

create or replace function public.active_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select o.id from public.organizations o where o.status = 'active';
$$;

drop trigger if exists aa0_entitlement_guard on public.properties;
drop trigger if exists aa0_entitlement_guard on public.organization_members;
drop trigger if exists aa0_entitlement_guard on public.media_assets;
drop trigger if exists aa0_entitlement_guard on public.leads;
drop trigger if exists aa0_entitlement_guard on public.customers;
drop trigger if exists aa0_entitlement_guard on public.appointments;
drop trigger if exists aa0_entitlement_guard on public.collections;
drop trigger if exists aa0_entitlement_guard on public.collection_items;
drop function if exists public.platform_record_payment_event(uuid, text, text, public.payment_event_status, timestamptz, numeric, public.currency_code);
drop function if exists public.public_site_state(uuid);
drop function if exists public.org_entitlement(uuid);
drop function if exists public.entitlement_write_guard();
drop function if exists public.org_entitlement_core(uuid);
drop table if exists public.subscription_payment_events;
drop type if exists public.payment_event_status;
alter table public.platform_settings drop column if exists enforce_subscription_policy;
alter table public.platform_settings drop column if exists paid_grace_days;
alter table public.platform_settings drop column if exists site_suspend_after_days;
notify pgrst, 'reload schema';

do $kontrol$
begin
  if to_regclass('public.subscription_payment_events') is not null
     or exists (select 1 from pg_trigger where tgname = 'aa0_entitlement_guard' and not tgisinternal)
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.active_org_ids()')) is distinct from '28d0e3a4392d74abd9bfb3c2c4f195d7' then
    raise exception 'KONTROL: tablo/tetikleyici kaldı ya da active_org_ids() eski tanımına dönmedi; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
