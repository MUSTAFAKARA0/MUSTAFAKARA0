-- =============================================================================
-- "Yalnız site ve ilan" kipi (supabase/pending/20270617000001_site_only.sql, SO) — 5/5 GERİ DÖNÜŞ
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). İşaretli ofis varken DURUR: korumayı sessizce kaldırmak o ofiste
-- müşteri verisi toplamayı açardı. Önce konsoldan kip kapatılır. Müşteri ve ilan verisi değişmez.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
begin
  if to_regclass('public.org_feature_grants') is not null
     and (select count(*) from public.org_feature_grants where feature_key = 'org.site_only') > 0 then
    raise exception 'DUR: yalnız site ve ilan kipinde ofis var; önce konsoldan kapatın';
  end if;
end
$koruma$;

drop trigger if exists aa0_site_only_guard on public.customers;
drop trigger if exists aa0_site_only_guard on public.leads;
drop trigger if exists aa0_site_only_guard on public.appointments;
drop trigger if exists aa0_site_only_guard on public.collections;
drop trigger if exists aa0_site_only_guard on public.search_criteria;
drop trigger if exists aa0_site_only_guard on public.tasks;
drop trigger if exists aa0_site_only_guard on public.customer_tags;
drop trigger if exists aa0_site_only_guard on public.property_locations;
drop trigger if exists aa0_site_only_guard on public.property_events;
drop function if exists public.platform_set_site_only(uuid, boolean);
drop function if exists public.site_only_guard();
drop function if exists public.public_site_only(uuid);
delete from public.feature_catalog where key = 'org.site_only';
notify pgrst, 'reload schema';

do $kontrol$
begin
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('public_site_only', 'site_only_guard', 'platform_set_site_only'))
     or exists (select 1 from pg_trigger where tgname = 'aa0_site_only_guard' and not tgisinternal)
     or exists (select 1 from public.feature_catalog where key = 'org.site_only') then
    raise exception 'KONTROL: kipin nesnelerinden biri kaldı; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
