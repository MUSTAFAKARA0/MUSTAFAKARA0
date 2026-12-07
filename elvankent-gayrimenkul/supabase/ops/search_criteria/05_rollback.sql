-- =============================================================================
-- Yapılandırılmış müşteri talep kriterleri — 5/5 GERİ DÖNÜŞ (20261222000001_search_criteria.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). Müşteri ve talep verisi DEĞİŞMEZ; arama kriterleri, konumları,
-- geçmişi ve pazarlama izni sütunu silinir. ÖNCE uygulamayı P2-D öncesi sürüme döndürün (yeni kod bu tabloları okur).
-- DURUR: kriter ya da pazarlama izni kaydı varsa (ofis / kişi verisi kaybolur) — önce dışa aktarın.
-- Bilinçli geri dönüş için aynı oturumda önce:  set karay.sc_rollback_force = 'evet';
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
begin
  if coalesce(current_setting('karay.sc_rollback_force', true), '') = 'evet' then
    return;
  end if;
  if to_regclass('public.search_criteria') is not null and (select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.search_criteria', false, false, '') columns n text path 'n') x limit 1) > 0 then
    raise exception 'DUR: arama kriteri kaydı var — önce dışa aktarın (README)';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'customers' and column_name = 'marketing_consent_at')
     and (select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.customers where marketing_consent_at is not null', false, false, '') columns n text path 'n') x limit 1) > 0 then
    raise exception 'DUR: pazarlama izni kaydı var — önce dışa aktarın (README)';
  end if;
end
$koruma$;

drop trigger if exists customers_search_criteria_consent on public.customers;
drop function if exists public.customers_search_criteria_consent();
drop trigger if exists customers_search_criteria_follow on public.customers;
drop function if exists public.customers_search_criteria_follow();
drop function if exists public.submit_search_request(uuid, text, text, text, text, jsonb, boolean, boolean, uuid, text, text);
drop function if exists public.crm_set_criteria_status(uuid, integer, text);
drop function if exists public.crm_save_criteria(uuid, uuid, uuid, integer, uuid, jsonb);
drop function if exists public._crm_criteria_write(public.search_criteria, jsonb, text, uuid);
drop function if exists public._crm_criteria_snapshot(uuid);
drop function if exists public._crm_criteria_fingerprint(jsonb);
drop table if exists public.search_criteria_events;
drop table if exists public.search_criteria_locations;
drop table if exists public.search_criteria;
drop function if exists public.search_criteria_location_guard();
drop function if exists public.search_criteria_guard();
alter table public.customers drop column if exists marketing_consent_at;

notify pgrst, 'reload schema';
commit;
