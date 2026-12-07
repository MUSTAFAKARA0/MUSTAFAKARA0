-- =============================================================================
-- Satış aşamaları, Kanban ve zaman çizelgesi — 5/5 GERİ DÖNÜŞ (20261215000001_sales_pipeline.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). Talepler ve durumları DEĞİŞMEZ; aşama, sonuç, kayıp nedeni,
-- tahmini değer ve öncelik sütunları ile özel aşamalar ve aşama geçmişi silinir.
-- DURUR: özel aşama, aşama geçmişi ya da tahmini değer girilmiş talep varsa (ofis verisi kaybolur) — önce dışa aktarın.
-- Bilinçli geri dönüş için aynı oturumda önce:  set karay.sp_rollback_force = 'evet';
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
begin
  if coalesce(current_setting('karay.sp_rollback_force', true), '') = 'evet' then
    return;
  end if;
  if to_regclass('public.pipeline_stages') is not null and (select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.pipeline_stages where system_key is null', false, false, '') columns n text path 'n') x limit 1) > 0 then
    raise exception 'DUR: ofislerin eklediği özel aşama var — önce dışa aktarın (README)';
  end if;
  if to_regclass('public.lead_stage_events') is not null and (select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.lead_stage_events', false, false, '') columns n text path 'n') x limit 1) > 0 then
    raise exception 'DUR: aşama geçmişi kaydı var — önce dışa aktarın (README)';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'leads' and column_name = 'expected_value')
     and (select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.leads where expected_value is not null or outcome is not null or priority <> ''normal'' or lost_note is not null', false, false, '') columns n text path 'n') x limit 1) > 0 then
    raise exception 'DUR: tahmini değer ya da satış sonucu girilmiş talep var — önce dışa aktarın (README)';
  end if;
end
$koruma$;

drop policy if exists crm_scope on public.lead_stage_events;
drop trigger if exists leads_after_stage_change on public.leads;
drop trigger if exists leads_stage_guard on public.leads;
drop trigger if exists organizations_pipeline_stages on public.organizations;
drop trigger if exists a1_pipeline_stage_guard on public.pipeline_stages;
drop function if exists public.crm_customer_timeline(uuid, integer);
drop function if exists public.crm_pipeline_summary(uuid, boolean);
drop function if exists public.crm_feature_check(uuid, text);
drop function if exists public.crm_reorder_stages(uuid, uuid[]);
drop function if exists public.crm_move_lead(uuid, uuid, integer, uuid, text, text);
drop function if exists public.leads_after_stage_change();
drop function if exists public.leads_stage_guard();
drop function if exists public.pipeline_stage_guard();
drop function if exists public.crm_stage_write_check(uuid);
drop function if exists public.pipeline_stages_on_org_insert();
drop function if exists public.seed_pipeline_stages(uuid);
alter table public.leads drop column if exists stage_id, drop column if exists stage_changed_at, drop column if exists outcome, drop column if exists lost_reason, drop column if exists lost_note, drop column if exists expected_value, drop column if exists priority, drop column if exists version;
drop table if exists public.lead_stage_events;
drop table if exists public.pipeline_stages;

notify pgrst, 'reload schema';
commit;
