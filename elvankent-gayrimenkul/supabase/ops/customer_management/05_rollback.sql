-- =============================================================================
-- Müşteri yönetimi ve danışman görünürlüğü — 5/5 GERİ DÖNÜŞ (20261209000001_customer_management.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). Önce görünürlük politikaları ve tetikleyiciler (danışmanlar
-- yeniden bütün kayıtları görür), sonra P2-0 düzenleme kilidi CM öncesi hâline döner, fonksiyonlar, tablolar ve sütunlar kaldırılır.
-- DURUR: silme defterinde kayıt (KVKK kanıtı), ek iletişim / etiket ya da anonimleştirilmiş müşteri varsa — önce dışa aktarın
-- (README "Geri dönüşten önce"). Talep, randevu ve müşteri kayıtları DEĞİŞMEZ; profil alanları (yaşam döngüsü, sorumlu, arşiv) silinir.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
begin
  -- Bilinçli geri dönüş (veriler dışa aktarıldıktan sonra): aynı oturumda önce  set karay.cm_rollback_force = 'evet';
  if coalesce(current_setting('karay.cm_rollback_force', true), '') = 'evet' then
    return;
  end if;
  if to_regclass('public.privacy_erasure_ledger') is not null and (select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.privacy_erasure_ledger', false, false, '') columns n text path 'n') x limit 1) > 0 then
    raise exception 'DUR: silme defterinde kayıt var (KVKK kanıtı) — önce dışa aktarın (README)';
  end if;
  if to_regclass('public.customer_contacts') is not null and ((select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.customer_contacts', false, false, '') columns n text path 'n') x limit 1) > 0 or (select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.customer_tag_links', false, false, '') columns n text path 'n') x limit 1) > 0) then
    raise exception 'DUR: ek iletişim ya da etiket kaydı var — önce dışa aktarın (README)';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'customers' and column_name = 'anonymized_at')
     and (select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.customers where anonymized_at is not null', false, false, '') columns n text path 'n') x limit 1) > 0 then
    raise exception 'DUR: anonimleştirilmiş müşteri var — geri dönüş önerilmez (README)';
  end if;
end
$koruma$;

drop policy if exists crm_scope on public.customers;
drop policy if exists crm_scope on public.leads;
drop policy if exists crm_customer_scope on public.leads;
drop policy if exists crm_customer_scope_update on public.leads;
drop policy if exists crm_scope on public.appointments;
drop policy if exists crm_customer_scope on public.appointments;
drop policy if exists crm_customer_scope_update on public.appointments;
drop policy if exists crm_scope on public.lead_activities;
drop policy if exists crm_scope on public.collections;
drop policy if exists crm_scope on public.collection_items;
drop policy if exists crm_scope on public.customer_contacts;
drop policy if exists crm_scope on public.customer_tag_links;
drop trigger if exists ab_crm_scope_guard on public.customers;
drop trigger if exists ab_crm_scope_guard on public.leads;
drop trigger if exists ab_crm_scope_guard on public.appointments;
drop trigger if exists customers_assignee_guard on public.customers;
drop trigger if exists ab_customer_system_columns on public.customers;
drop trigger if exists organizations_crm_settings on public.organizations;
drop trigger if exists crm_settings_audit on public.crm_settings;

-- P2-0 (FM) düzenleme kilidi gövdesi ve aa2 argümanları (CM öncesi hâli)
create or replace function public.entitlement_edit_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  e record;
  v_old jsonb;
  v_new jsonb;
  v_generated text[];
begin
  if (select auth.uid()) is null then
    return new;
  end if;
  if not exists (select 1 from public.platform_settings ps
                  where ps.id and coalesce(ps.enforce_subscription_policy, false) and coalesce(ps.restricted_edit_lock, false)) then
    return new;
  end if;
  select * into e from public.org_entitlement_core(new.organization_id);
  if coalesce(e.can_write, false) then
    return new;
  end if;

  -- Üretilen sütunlar (ör. customers.phone_key) BEFORE tetikleyicide henüz hesaplanmamıştır: karşılaştırma dışı
  select coalesce(array_agg(a.attname::text), '{}') into v_generated
    from pg_attribute a where a.attrelid = tg_relid and a.attgenerated <> '' and not a.attisdropped;
  -- Argümansız tetikleyicide (ör. seçki kalemi) TG_ARGV boştur/NULL'dur: hiçbir sütun serbest değildir
  v_old := to_jsonb(old) - coalesce(tg_argv, '{}'::text[]) - v_generated;
  v_new := to_jsonb(new) - coalesce(tg_argv, '{}'::text[]) - v_generated;
  if v_old is distinct from v_new then
    raise exception 'subscription_restricted' using errcode = 'P0001',
      hint = 'Abonelik kısıtlı: içerik düzenlenemez. Yayından kaldırma, silme, dışa aktarma ve kişisel veri silme açıktır.';
  end if;

  -- İzinli sütunlarda yalnız izinli yön (çöp kutusundan geri yükleme L'de, aa0'da reddedilir)
  if tg_table_name = 'properties' then
    if new.status is distinct from old.status and new.status not in ('draft', 'pending', 'archived') then
      raise exception 'subscription_restricted' using errcode = 'P0001',
        hint = 'Abonelik kısıtlı: ilan yalnız yayından kaldırılabilir ya da arşivlenebilir.';
    end if;
  elsif tg_table_name = 'leads' then
    if new.status is distinct from old.status and new.status not in ('closed', 'cancelled') then
      raise exception 'subscription_restricted' using errcode = 'P0001',
        hint = 'Abonelik kısıtlı: talep yalnız kapatılabilir ya da iptal edilebilir.';
    end if;
  elsif tg_table_name = 'appointments' then
    if new.status is distinct from old.status and new.status <> 'cancelled' then
      raise exception 'subscription_restricted' using errcode = 'P0001',
        hint = 'Abonelik kısıtlı: randevu yalnız iptal edilebilir.';
    end if;
  elsif tg_table_name = 'collections' then
    if old.revoked_at is not null and new.revoked_at is null then
      raise exception 'subscription_restricted' using errcode = 'P0001',
        hint = 'Abonelik kısıtlı: iptal edilmiş seçki bağlantısı yeniden açılamaz.';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.entitlement_edit_guard() from public, anon, authenticated;
drop trigger if exists aa2_entitlement_edit_guard on public.customers;
create trigger aa2_entitlement_edit_guard before update on public.customers
  for each row execute function public.entitlement_edit_guard('deleted_at', 'deleted_by', 'updated_at');
drop trigger if exists aa2_entitlement_edit_guard on public.appointments;
create trigger aa2_entitlement_edit_guard before update on public.appointments
  for each row execute function public.entitlement_edit_guard('status', 'cancelled_at', 'updated_at');

drop function if exists public.privacy_reapply_erasures();
drop function if exists public.crm_customer_export(uuid);
drop function if exists public.crm_purge_customer(uuid, text);
drop function if exists public.crm_anonymize_customer(uuid);
drop function if exists public._crm_purge_core(uuid);
drop function if exists public._crm_anonymize_core(uuid);
drop function if exists public.crm_claim_lead(uuid);
drop function if exists public.crm_transfer_ownership(uuid, uuid, uuid, boolean);
drop function if exists public.crm_merge_customers(uuid, uuid);
drop function if exists public.crm_customer_duplicates(uuid);
drop function if exists public.crm_scope_guard();
drop function if exists public.crm_customer_system_columns_guard();
drop function if exists public.crm_settings_on_org_insert();
drop function if exists public.crm_settings_stamp();
drop function if exists public.crm_collection_visible(uuid);
drop function if exists public.crm_lead_visible(uuid);
drop function if exists public.crm_lead_mine(uuid);
drop function if exists public.crm_customer_visible(uuid);
drop function if exists public.crm_customer_linked(uuid);
drop function if exists public.crm_linked_customer_ids();
drop function if exists public.crm_pool_org_ids();
drop function if exists public.crm_all_org_ids();
drop function if exists public.crm_agent_scope(uuid);
drop table if exists public.customer_tag_links;
drop table if exists public.customer_tags;
drop table if exists public.customer_contacts;
drop table if exists public.privacy_erasure_ledger;
drop table if exists public.crm_settings;
drop function if exists public.crm_child_tenant_guard();
drop index if exists public.leads_org_assigned_idx;
drop index if exists public.appointments_customer_assigned_idx;
alter table public.customers drop constraint if exists customers_reachable;
alter table public.customers add constraint customers_reachable check (phone is not null or email is not null) not valid;
alter table public.customers drop constraint if exists customers_merged_self, drop constraint if exists customers_area_check, drop constraint if exists customers_preferred_contact_check, drop constraint if exists customers_customer_type_check, drop constraint if exists customers_lifecycle_stage_check;
alter table public.customers drop column if exists merged_into, drop column if exists anonymized_at, drop column if exists archived_at, drop column if exists area, drop column if exists preferred_contact, drop column if exists customer_type, drop column if exists lifecycle_stage, drop column if exists assigned_to;

notify pgrst, 'reload schema';
commit;
