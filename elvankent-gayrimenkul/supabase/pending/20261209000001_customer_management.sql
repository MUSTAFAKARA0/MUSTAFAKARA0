-- =============================================================================
-- P2-A · Müşteri yönetimi, danışman görünürlüğü ve kişisel veri işlemleri (CM)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya uygulanmaz. Yayına sahibin yazılı onayı ve
-- supabase/ops/customer_management/ betikleriyle alınır. Ön koşul: FM (20261208000001_feature_matrix.sql) ve L
-- (20261207000001_subscription_entitlements.sql) canlıda; 01 denetler.
--
-- Onay: sahip, "KARAYS 3.0 – P2-0 Kabulü ve P2-A Başlangıç Onayı" §5. Mevcut CRM yeniden yazılmaz: tablolar korunur, sütun ve
-- yeni tablolar eklenir, mevcut izin veren (permissive) politikaların ÜZERİNE kısıtlayıcı (restrictive) politikalar eklenir.
--
-- 1) Danışman görünürlüğü — crm_settings.agent_scope:
--      all       ofisin bütün CRM kayıtları (MEVCUT ofisler bu değerle başlar: davranış birebir aynı)
--      own       yalnız şu an kendisine atanmış kayıtlar (YENİ ofislerin varsayılanı)
--      own_pool  kendisine atanmışlar + atanmamış ortak havuz
--    Sahip ve yönetici her zaman hepsini görür. Kayıt kuralı:
--      müşteri  ⇔ customers.assigned_to = ben  ya da  bana atanmış talep / etkin randevu  ya da  (havuz) atanmamış müşteri
--      talep    ⇔ leads.assigned_to = ben  ya da  (havuz) atanmamış
--      randevu  ⇔ appointments.assigned_to = ben  ya da  atanmamış ve talebi bana atanmış  ya da  (havuz) atanmamış
--      etkinlik, seçki, seçki kalemi, ek iletişim, etiket bağlantısı ⇔ bağlı olduğu talep / müşteri / seçki görünür
--    created_by görünürlük VERMEZ (müşterisiz seçki hariç: kişisel veri içermez). Atama değişince eski danışman erişimini bir
--    sonraki sorguda kaybeder (RLS her sorguda güncel atamaya ve üyeliğe bakar; JWT'deki eski bilgi yetki vermez).
--    own / own_pool ofislerinde danışman atamayı değiştiremez: yeni kayıt kendisine atanır, havuzdan "Üstlen" atomik RPC'dir,
--    devir yalnız sahip / yöneticidedir (crm_transfer_ownership).
-- 2) Müşteri profili: sorumlu danışman, yaşam döngüsü, müşteri tipi, tercih edilen iletişim kanalı, bölge, arşiv.
-- 3) Ek iletişim bilgileri (customer_contacts), etiketler (customer_tags + customer_tag_links).
-- 4) Kopya tespiti (crm_customer_duplicates, RLS ile) ve güvenli birleştirme (crm_merge_customers).
-- 5) Toplu danışman devri (crm_transfer_ownership) ve havuzdan üstlenme (crm_claim_lead).
-- 6) Kişisel veri: arşiv (geri alınır) · anonimleştirme (crm_anonymize_customer, varsayılan) · kalıcı silme
--    (crm_purge_customer, yalnız sahip) · dışa aktarma (crm_customer_export, RLS ile). Silme defteri
--    (privacy_erasure_ledger) kişisel veri içermez; yedekten geri yüklemeden sonra privacy_reapply_erasures() defteri yeniden
--    uygular (runbook adımı).
--
-- Abonelik ve paket uyumu (P1-C + P2-0):
--   * Yeni tablolar aa0 (abonelik: yeni kayıt), aa1 (paket: crm.customers) ve aa2 (kısıtlıda düzenleme kilidi) korumalarına
--     bağlıdır. Arşiv, devir (atama) ve silme kısıtlıda açıktır; profil, etiket ve iletişim düzenlemesi kilitlidir.
--   * Kısıtlı ofiste devir yalnız mevcut kaydın atamasını değiştirir; yeni kayıt açmaz. Havuzdan üstlenme ve birleştirme yeni
--     iş açtığı için kısıtlıda kapalıdır. Anonimleştirme, kalıcı silme ve dışa aktarma her aşamada açıktır (KVKK).
--   * entitlement_edit_guard (FM) yalnız bir noktada genişler: aynı işlemde silme defterine yazılmış kurumun kişisel veri
--     temizliği kilide takılmaz. Deftere yalnız tanımlayıcı (security definer) fonksiyonlar yazabilir; istemcinin yetkisi yok.
--
-- Tekrar çalıştırılabilir. Mevcut veri değişmez; yalnız mevcut ofisler için crm_settings satırı ('all') eklenir.
--
-- GERİ DÖNÜŞ: (05_rollback.sql — ayrıca entitlement_edit_guard FM gövdesine ve aa2 tetikleyici argümanlarına döner.
--   05, silme defterinde kayıt, ek iletişim / etiket ya da anonimleştirilmiş müşteri varsa DURUR: önce dışa aktarın.)
--   drop policy if exists crm_scope on public.customers;
--   drop policy if exists crm_scope on public.leads;
--   drop policy if exists crm_customer_scope on public.leads;
--   drop policy if exists crm_customer_scope_update on public.leads;
--   drop policy if exists crm_scope on public.appointments;
--   drop policy if exists crm_customer_scope on public.appointments;
--   drop policy if exists crm_customer_scope_update on public.appointments;
--   drop policy if exists crm_scope on public.lead_activities;
--   drop policy if exists crm_scope on public.collections;
--   drop policy if exists crm_scope on public.collection_items;
--   drop policy if exists crm_scope on public.customer_contacts;
--   drop policy if exists crm_scope on public.customer_tag_links;
--   drop trigger if exists ab_crm_scope_guard on public.customers;
--   drop trigger if exists ab_crm_scope_guard on public.leads;
--   drop trigger if exists ab_crm_scope_guard on public.appointments;
--   drop trigger if exists customers_assignee_guard on public.customers;
--   drop trigger if exists ab_customer_system_columns on public.customers;
--   drop trigger if exists organizations_crm_settings on public.organizations;
--   drop trigger if exists crm_settings_audit on public.crm_settings;
--   drop function if exists public.privacy_reapply_erasures();
--   drop function if exists public.crm_customer_export(uuid);
--   drop function if exists public.crm_purge_customer(uuid, text);
--   drop function if exists public.crm_anonymize_customer(uuid);
--   drop function if exists public._crm_purge_core(uuid);
--   drop function if exists public._crm_anonymize_core(uuid);
--   drop function if exists public.crm_claim_lead(uuid);
--   drop function if exists public.crm_transfer_ownership(uuid, uuid, uuid, boolean);
--   drop function if exists public.crm_merge_customers(uuid, uuid);
--   drop function if exists public.crm_customer_duplicates(uuid);
--   drop function if exists public.crm_scope_guard();
--   drop function if exists public.crm_customer_system_columns_guard();
--   drop function if exists public.crm_settings_on_org_insert();
--   drop function if exists public.crm_settings_stamp();
--   drop function if exists public.crm_collection_visible(uuid);
--   drop function if exists public.crm_lead_visible(uuid);
--   drop function if exists public.crm_lead_mine(uuid);
--   drop function if exists public.crm_customer_visible(uuid);
--   drop function if exists public.crm_customer_linked(uuid);
--   drop function if exists public.crm_linked_customer_ids();
--   drop function if exists public.crm_pool_org_ids();
--   drop function if exists public.crm_all_org_ids();
--   drop function if exists public.crm_agent_scope(uuid);
--   drop table if exists public.customer_tag_links;
--   drop table if exists public.customer_tags;
--   drop table if exists public.customer_contacts;
--   drop table if exists public.privacy_erasure_ledger;
--   drop table if exists public.crm_settings;
--   drop function if exists public.crm_child_tenant_guard();
--   drop index if exists public.leads_org_assigned_idx;
--   drop index if exists public.appointments_customer_assigned_idx;
--   alter table public.customers drop constraint if exists customers_reachable;
--   alter table public.customers add constraint customers_reachable check (phone is not null or email is not null) not valid;
--   alter table public.customers drop constraint if exists customers_merged_self, drop constraint if exists customers_area_check, drop constraint if exists customers_preferred_contact_check, drop constraint if exists customers_customer_type_check, drop constraint if exists customers_lifecycle_stage_check;
--   alter table public.customers drop column if exists merged_into, drop column if exists anonymized_at, drop column if exists archived_at, drop column if exists area, drop column if exists preferred_contact, drop column if exists customer_type, drop column if exists lifecycle_stage, drop column if exists assigned_to;
-- =============================================================================

-- -----------------------------------------------------------------------------
-- (1) Ayar: danışman görünürlüğü
-- -----------------------------------------------------------------------------
create table if not exists public.crm_settings (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  agent_scope text not null default 'own' check (agent_scope in ('all', 'own', 'own_pool')),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

-- Mevcut ofisler: davranış değişmez (hepsini görür). Yeni ofisler tetikleyiciyle 'own' alır.
insert into public.crm_settings (organization_id, agent_scope)
select o.id, 'all' from public.organizations o
on conflict (organization_id) do nothing;

alter table public.crm_settings enable row level security;
revoke all on public.crm_settings from anon, authenticated;
grant select on public.crm_settings to authenticated;
grant update (agent_scope) on public.crm_settings to authenticated;

drop policy if exists crm_settings_read on public.crm_settings;
create policy crm_settings_read on public.crm_settings for select to authenticated
  using (organization_id in (select public.user_org_ids()));
drop policy if exists crm_settings_update on public.crm_settings;
create policy crm_settings_update on public.crm_settings for update to authenticated
  using (organization_id in (select public.user_org_ids('settings.manage')))
  with check (organization_id in (select public.user_org_ids('settings.manage')));

create or replace function public.crm_settings_on_org_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.crm_settings (organization_id, agent_scope) values (new.id, 'own')
  on conflict (organization_id) do nothing;
  return null;
end;
$$;
revoke all on function public.crm_settings_on_org_insert() from public, anon, authenticated;

drop trigger if exists organizations_crm_settings on public.organizations;
create trigger organizations_crm_settings after insert on public.organizations
  for each row execute function public.crm_settings_on_org_insert();

create or replace function public.crm_settings_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.organization_id <> old.organization_id then
    raise exception 'organization_immutable' using errcode = '42501';
  end if;
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  if new.agent_scope is distinct from old.agent_scope then
    perform public.write_audit(new.organization_id, 'crm.scope_changed', 'crm_settings', new.organization_id::text, null,
      jsonb_build_object('from', old.agent_scope, 'to', new.agent_scope));
  end if;
  return new;
end;
$$;
revoke all on function public.crm_settings_stamp() from public, anon, authenticated;

drop trigger if exists crm_settings_audit on public.crm_settings;
create trigger crm_settings_audit before update on public.crm_settings
  for each row execute function public.crm_settings_stamp();

-- -----------------------------------------------------------------------------
-- (2) Müşteri profili
-- -----------------------------------------------------------------------------
alter table public.customers
  add column if not exists assigned_to uuid references auth.users (id) on delete set null,
  add column if not exists lifecycle_stage text not null default 'prospect',
  add column if not exists customer_type text,
  add column if not exists preferred_contact text,
  add column if not exists area text,
  add column if not exists archived_at timestamptz,
  add column if not exists anonymized_at timestamptz,
  add column if not exists merged_into uuid references public.customers (id) on delete set null;

alter table public.customers drop constraint if exists customers_lifecycle_stage_check;
alter table public.customers add constraint customers_lifecycle_stage_check
  check (lifecycle_stage in ('prospect', 'active', 'client', 'dormant', 'lost'));
alter table public.customers drop constraint if exists customers_customer_type_check;
alter table public.customers add constraint customers_customer_type_check
  check (customer_type is null or customer_type in ('buyer', 'seller', 'tenant', 'landlord', 'investor'));
alter table public.customers drop constraint if exists customers_preferred_contact_check;
alter table public.customers add constraint customers_preferred_contact_check
  check (preferred_contact is null or preferred_contact in ('phone', 'whatsapp', 'email'));
alter table public.customers drop constraint if exists customers_area_check;
alter table public.customers add constraint customers_area_check check (area is null or char_length(area) <= 120);
alter table public.customers drop constraint if exists customers_merged_self;
alter table public.customers add constraint customers_merged_self check (merged_into is null or merged_into <> id);
-- Anonimleştirilmiş müşteri iletişim bilgisi taşımaz
alter table public.customers drop constraint if exists customers_reachable;
alter table public.customers add constraint customers_reachable
  check (phone is not null or email is not null or anonymized_at is not null);

create index if not exists customers_org_assigned_idx on public.customers (organization_id, assigned_to) where deleted_at is null;
create index if not exists customers_org_lifecycle_idx on public.customers (organization_id, lifecycle_stage) where deleted_at is null;
create index if not exists leads_org_assigned_idx on public.leads (organization_id, assigned_to) where deleted_at is null;
create index if not exists appointments_customer_assigned_idx on public.appointments (customer_id, assigned_to);

-- -----------------------------------------------------------------------------
-- (3) Ek iletişim bilgileri ve etiketler
-- -----------------------------------------------------------------------------
create table if not exists public.customer_contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  kind text not null check (kind in ('phone', 'whatsapp', 'email')),
  value text not null check (char_length(value) between 3 and 160),
  value_key text generated always as (
    case when kind = 'email' then lower(btrim(value))
         else nullif(right(regexp_replace(value, '[^0-9]', '', 'g'), 10), '') end
  ) stored,
  label text check (label is null or char_length(label) <= 40),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint customer_contacts_email_lower check (kind <> 'email' or value = lower(value)),
  constraint customer_contacts_key_present check (value_key is not null)
);
create index if not exists customer_contacts_customer_idx on public.customer_contacts (customer_id);
create index if not exists customer_contacts_org_key_idx on public.customer_contacts (organization_id, value_key);
create unique index if not exists customer_contacts_unique on public.customer_contacts (customer_id, kind, value_key);

create table if not exists public.customer_tags (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists customer_tags_org_name_idx on public.customer_tags (organization_id, lower(btrim(name)));

create table if not exists public.customer_tag_links (
  customer_id uuid not null references public.customers (id) on delete cascade,
  tag_id uuid not null references public.customer_tags (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (customer_id, tag_id)
);
create index if not exists customer_tag_links_tag_idx on public.customer_tag_links (tag_id);

-- Kurum her zaman bağlı kayıttan okunur (istemcinin gönderdiği organization_id'ye güvenilmez)
create or replace function public.crm_child_tenant_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  if tg_op = 'UPDATE' and new.organization_id <> old.organization_id then
    raise exception 'organization_immutable' using errcode = '42501';
  end if;
  select c.organization_id into v_org from public.customers c where c.id = new.customer_id;
  if v_org is null then
    raise exception 'invalid_customer' using errcode = '23503';
  end if;
  new.organization_id := v_org;
  -- İç içe IF: plpgsql, tabloda olmayan NEW alanını içeren ifadeyi hazırlarken hata verir
  if tg_table_name = 'customer_tag_links' then
    if not exists (select 1 from public.customer_tags t where t.id = new.tag_id and t.organization_id = v_org) then
      raise exception 'cross_tenant_reference' using errcode = '42501';
    end if;
  elsif tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, (select auth.uid()));
  end if;
  return new;
end;
$$;
revoke all on function public.crm_child_tenant_guard() from public, anon, authenticated;

-- Tetikleyici sırası ada göre: a0_ (kurum düzeltme) → aa0 (abonelik) → aa1 (paket) → aa2 (düzenleme kilidi)
drop trigger if exists a0_tenant_guard on public.customer_contacts;
create trigger a0_tenant_guard before insert or update on public.customer_contacts
  for each row execute function public.crm_child_tenant_guard();
drop trigger if exists a0_tenant_guard on public.customer_tag_links;
create trigger a0_tenant_guard before insert or update on public.customer_tag_links
  for each row execute function public.crm_child_tenant_guard();

drop trigger if exists aa0_entitlement_guard on public.customer_contacts;
create trigger aa0_entitlement_guard before insert on public.customer_contacts
  for each row execute function public.entitlement_write_guard();
drop trigger if exists aa0_entitlement_guard on public.customer_tags;
create trigger aa0_entitlement_guard before insert on public.customer_tags
  for each row execute function public.entitlement_write_guard();
drop trigger if exists aa0_entitlement_guard on public.customer_tag_links;
create trigger aa0_entitlement_guard before insert on public.customer_tag_links
  for each row execute function public.entitlement_write_guard();

drop trigger if exists aa1_feature_guard on public.customer_contacts;
create trigger aa1_feature_guard before insert on public.customer_contacts
  for each row execute function public.feature_write_guard('crm.customers');
drop trigger if exists aa1_feature_guard on public.customer_tags;
create trigger aa1_feature_guard before insert on public.customer_tags
  for each row execute function public.feature_write_guard('crm.customers');
drop trigger if exists aa1_feature_guard on public.customer_tag_links;
create trigger aa1_feature_guard before insert on public.customer_tag_links
  for each row execute function public.feature_write_guard('crm.customers');

drop trigger if exists aa2_entitlement_edit_guard on public.customer_contacts;
create trigger aa2_entitlement_edit_guard before update on public.customer_contacts
  for each row execute function public.entitlement_edit_guard();
drop trigger if exists aa2_entitlement_edit_guard on public.customer_tags;
create trigger aa2_entitlement_edit_guard before update on public.customer_tags
  for each row execute function public.entitlement_edit_guard();

alter table public.customer_contacts enable row level security;
alter table public.customer_tags enable row level security;
alter table public.customer_tag_links enable row level security;
revoke all on public.customer_contacts, public.customer_tags, public.customer_tag_links from anon, authenticated;
grant select, delete on public.customer_contacts to authenticated;
grant insert (customer_id, kind, value, label) on public.customer_contacts to authenticated;
grant update (value, label) on public.customer_contacts to authenticated;
grant select, delete on public.customer_tags to authenticated;
grant insert (organization_id, name) on public.customer_tags to authenticated;
grant update (name) on public.customer_tags to authenticated;
grant select, delete on public.customer_tag_links to authenticated;
grant insert (customer_id, tag_id) on public.customer_tag_links to authenticated;

drop policy if exists customer_contacts_read on public.customer_contacts;
create policy customer_contacts_read on public.customer_contacts for select to authenticated
  using (organization_id in (select public.user_org_ids('leads.read')));
drop policy if exists customer_contacts_write on public.customer_contacts;
create policy customer_contacts_write on public.customer_contacts for insert to authenticated
  with check (organization_id in (select public.user_org_ids('leads.update')));
drop policy if exists customer_contacts_update on public.customer_contacts;
create policy customer_contacts_update on public.customer_contacts for update to authenticated
  using (organization_id in (select public.user_org_ids('leads.update')))
  with check (organization_id in (select public.user_org_ids('leads.update')));
drop policy if exists customer_contacts_delete on public.customer_contacts;
create policy customer_contacts_delete on public.customer_contacts for delete to authenticated
  using (organization_id in (select public.user_org_ids('leads.update')));

drop policy if exists customer_tags_read on public.customer_tags;
create policy customer_tags_read on public.customer_tags for select to authenticated
  using (organization_id in (select public.user_org_ids('leads.read')));
drop policy if exists customer_tags_insert on public.customer_tags;
create policy customer_tags_insert on public.customer_tags for insert to authenticated
  with check (organization_id in (select public.user_org_ids('leads.update')));
drop policy if exists customer_tags_update on public.customer_tags;
create policy customer_tags_update on public.customer_tags for update to authenticated
  using (organization_id in (select public.user_org_ids('leads.delete')))
  with check (organization_id in (select public.user_org_ids('leads.delete')));
drop policy if exists customer_tags_delete on public.customer_tags;
create policy customer_tags_delete on public.customer_tags for delete to authenticated
  using (organization_id in (select public.user_org_ids('leads.delete')));

drop policy if exists customer_tag_links_read on public.customer_tag_links;
create policy customer_tag_links_read on public.customer_tag_links for select to authenticated
  using (organization_id in (select public.user_org_ids('leads.read')));
drop policy if exists customer_tag_links_insert on public.customer_tag_links;
create policy customer_tag_links_insert on public.customer_tag_links for insert to authenticated
  with check (organization_id in (select public.user_org_ids('leads.update')));
drop policy if exists customer_tag_links_delete on public.customer_tag_links;
create policy customer_tag_links_delete on public.customer_tag_links for delete to authenticated
  using (organization_id in (select public.user_org_ids('leads.update')));

-- -----------------------------------------------------------------------------
-- (6a) Silme defteri (kişisel veri İÇERMEZ: kurum, kayıt kimliği, işlem, zaman)
-- -----------------------------------------------------------------------------
create table if not exists public.privacy_erasure_ledger (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  subject_type text not null check (subject_type = 'customer'),
  subject_id uuid not null,
  action text not null check (action in ('anonymize', 'purge')),
  actor_id uuid references auth.users (id) on delete set null,
  txid bigint not null default txid_current(),
  created_at timestamptz not null default now()
);
create index if not exists privacy_erasure_ledger_org_idx on public.privacy_erasure_ledger (organization_id, created_at desc);
create index if not exists privacy_erasure_ledger_tx_idx on public.privacy_erasure_ledger (txid, organization_id);

alter table public.privacy_erasure_ledger enable row level security;
revoke all on public.privacy_erasure_ledger from anon, authenticated;
grant select (id, organization_id, subject_type, subject_id, action, actor_id, created_at) on public.privacy_erasure_ledger to authenticated;
drop policy if exists privacy_erasure_ledger_read on public.privacy_erasure_ledger;
create policy privacy_erasure_ledger_read on public.privacy_erasure_ledger for select to authenticated
  using (organization_id in (select public.user_org_ids('audit.read')));

-- -----------------------------------------------------------------------------
-- (1b) Görünürlük yardımcıları (tanımlayıcı: RLS döngüsü olmadan ilişkiyi okur; yalnız çağıranın kendi erişimini döner)
-- -----------------------------------------------------------------------------
create or replace function public.crm_agent_scope(p_org uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select s.agent_scope from public.crm_settings s where s.organization_id = p_org), 'own');
$$;

-- Çağıranın bütün CRM kayıtlarını gördüğü kurumlar: sahip / yönetici ya da görünürlük 'all'
create or replace function public.crm_all_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
    from public.organization_members m
    left join public.crm_settings s on s.organization_id = m.organization_id
   where m.user_id = (select auth.uid())
     and m.status = 'active'
     and (m.role in ('owner', 'admin') or coalesce(s.agent_scope, 'own') = 'all');
$$;

-- Çağıranın ortak havuzu gördüğü kurumlar
create or replace function public.crm_pool_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
    from public.organization_members m
    join public.crm_settings s on s.organization_id = m.organization_id and s.agent_scope = 'own_pool'
   where m.user_id = (select auth.uid())
     and m.status = 'active';
$$;

-- Müşteriye bana atanmış talep ya da etkin randevu üzerinden bağlanıyor muyum
create or replace function public.crm_customer_linked(p_customer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
           select 1 from public.leads l
            where l.customer_id = p_customer and l.deleted_at is null and l.assigned_to = (select auth.uid())
              and l.status not in ('closed', 'cancelled'))
      or exists (
           select 1 from public.appointments a
            where a.customer_id = p_customer and a.assigned_to = (select auth.uid()) and a.status in ('requested', 'confirmed'));
$$;

-- Politika için küme hâli: sorgu başına BİR KEZ hesaplanır (hashed subplan), satır başına fonksiyon çağrısı yok
create or replace function public.crm_linked_customer_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select l.customer_id from public.leads l
   where l.assigned_to = (select auth.uid()) and l.deleted_at is null and l.status not in ('closed', 'cancelled')
  union
  select a.customer_id from public.appointments a where a.assigned_to = (select auth.uid()) and a.status in ('requested', 'confirmed');
$$;

create or replace function public.crm_customer_visible(p_customer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.customers c
     where c.id = p_customer
       and c.organization_id in (select public.user_org_ids('leads.read'))
       and (
         c.organization_id in (select public.crm_all_org_ids())
         or c.assigned_to = (select auth.uid())
         or (c.assigned_to is null and c.organization_id in (select public.crm_pool_org_ids()))
         or public.crm_customer_linked(c.id)
       )
  );
$$;

create or replace function public.crm_lead_mine(p_lead uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.leads l where l.id = p_lead and l.assigned_to = (select auth.uid()));
$$;

create or replace function public.crm_lead_visible(p_lead uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.leads l
     where l.id = p_lead
       and l.organization_id in (select public.user_org_ids('leads.read'))
       and (
         l.organization_id in (select public.crm_all_org_ids())
         or l.assigned_to = (select auth.uid())
         or (l.assigned_to is null and l.organization_id in (select public.crm_pool_org_ids()))
       )
  );
$$;

create or replace function public.crm_collection_visible(p_collection uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.collections c
     where c.id = p_collection
       and c.organization_id in (select public.user_org_ids('collections.manage'))
       and (
         c.organization_id in (select public.crm_all_org_ids())
         or (c.customer_id is null and c.created_by = (select auth.uid()))
         or (c.customer_id is not null and public.crm_customer_visible(c.customer_id))
       )
  );
$$;

revoke all on function public.crm_agent_scope(uuid) from public, anon, authenticated;
revoke all on function public.crm_all_org_ids(), public.crm_pool_org_ids(),
  public.crm_customer_linked(uuid), public.crm_linked_customer_ids(), public.crm_customer_visible(uuid), public.crm_lead_mine(uuid),
  public.crm_lead_visible(uuid), public.crm_collection_visible(uuid) from public, anon;
grant execute on function public.crm_all_org_ids(), public.crm_pool_org_ids(),
  public.crm_customer_linked(uuid), public.crm_linked_customer_ids(), public.crm_customer_visible(uuid), public.crm_lead_mine(uuid),
  public.crm_lead_visible(uuid), public.crm_collection_visible(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- (1c) Kısıtlayıcı politikalar: mevcut izin veren politikaların ÜZERİNE (her iki koşul da sağlanmalı)
-- -----------------------------------------------------------------------------
drop policy if exists crm_scope on public.customers;
create policy crm_scope on public.customers as restrictive for all to authenticated
  using (
    organization_id in (select public.crm_all_org_ids())
    or assigned_to = (select auth.uid())
    or (assigned_to is null and organization_id in (select public.crm_pool_org_ids()))
    or id in (select public.crm_linked_customer_ids())
  )
  with check (
    organization_id in (select public.crm_all_org_ids())
    or assigned_to = (select auth.uid())
    or (assigned_to is null and organization_id in (select public.crm_pool_org_ids()))
    or id in (select public.crm_linked_customer_ids())
  );

drop policy if exists crm_scope on public.leads;
create policy crm_scope on public.leads as restrictive for all to authenticated
  using (
    organization_id in (select public.crm_all_org_ids())
    or assigned_to = (select auth.uid())
    or (assigned_to is null and organization_id in (select public.crm_pool_org_ids()))
  )
  with check (
    organization_id in (select public.crm_all_org_ids())
    or assigned_to = (select auth.uid())
    or (assigned_to is null and organization_id in (select public.crm_pool_org_ids()))
  );
-- Talep yalnız görünen müşteriye bağlanabilir (başkasının müşterisine talep açıp görünürlük kazanılamaz)
-- (Alt tablolarda bağlı kayıt, ÇAĞIRANIN RLS'iyle okunur: satır başına tanımlayıcı fonksiyon çağrısı yok, birincil anahtar araması)
drop policy if exists crm_customer_scope on public.leads;
create policy crm_customer_scope on public.leads as restrictive for insert to authenticated
  with check (organization_id in (select public.crm_all_org_ids()) or exists (select 1 from public.customers c where c.id = customer_id));
drop policy if exists crm_customer_scope_update on public.leads;
create policy crm_customer_scope_update on public.leads as restrictive for update to authenticated
  using (true)
  with check (organization_id in (select public.crm_all_org_ids()) or exists (select 1 from public.customers c where c.id = customer_id));

drop policy if exists crm_scope on public.appointments;
create policy crm_scope on public.appointments as restrictive for all to authenticated
  using (
    organization_id in (select public.crm_all_org_ids())
    or assigned_to = (select auth.uid())
    or (assigned_to is null and (organization_id in (select public.crm_pool_org_ids())
                                 or (lead_id is not null and public.crm_lead_mine(lead_id))))
  )
  with check (
    organization_id in (select public.crm_all_org_ids())
    or assigned_to = (select auth.uid())
    or (assigned_to is null and (organization_id in (select public.crm_pool_org_ids())
                                 or (lead_id is not null and public.crm_lead_mine(lead_id))))
  );
drop policy if exists crm_customer_scope on public.appointments;
create policy crm_customer_scope on public.appointments as restrictive for insert to authenticated
  with check (organization_id in (select public.crm_all_org_ids())
              or (exists (select 1 from public.customers c where c.id = customer_id)
                  and (lead_id is null or exists (select 1 from public.leads l where l.id = lead_id))));
drop policy if exists crm_customer_scope_update on public.appointments;
create policy crm_customer_scope_update on public.appointments as restrictive for update to authenticated
  using (true)
  with check (organization_id in (select public.crm_all_org_ids())
              or (exists (select 1 from public.customers c where c.id = customer_id)
                  and (lead_id is null or exists (select 1 from public.leads l where l.id = lead_id))));

drop policy if exists crm_scope on public.lead_activities;
create policy crm_scope on public.lead_activities as restrictive for all to authenticated
  using (organization_id in (select public.crm_all_org_ids()) or exists (select 1 from public.leads l where l.id = lead_id))
  with check (organization_id in (select public.crm_all_org_ids()) or exists (select 1 from public.leads l where l.id = lead_id));

drop policy if exists crm_scope on public.collections;
create policy crm_scope on public.collections as restrictive for all to authenticated
  using (
    organization_id in (select public.crm_all_org_ids())
    or (customer_id is null and created_by = (select auth.uid()))
    or (customer_id is not null and exists (select 1 from public.customers c where c.id = customer_id))
  )
  with check (
    organization_id in (select public.crm_all_org_ids())
    or (customer_id is null and created_by = (select auth.uid()))
    or (customer_id is not null and exists (select 1 from public.customers c where c.id = customer_id))
  );

drop policy if exists crm_scope on public.collection_items;
create policy crm_scope on public.collection_items as restrictive for all to authenticated
  using (organization_id in (select public.crm_all_org_ids()) or exists (select 1 from public.collections c where c.id = collection_id))
  with check (organization_id in (select public.crm_all_org_ids()) or exists (select 1 from public.collections c where c.id = collection_id));

drop policy if exists crm_scope on public.customer_contacts;
create policy crm_scope on public.customer_contacts as restrictive for all to authenticated
  using (organization_id in (select public.crm_all_org_ids()) or exists (select 1 from public.customers c where c.id = customer_id))
  with check (organization_id in (select public.crm_all_org_ids()) or exists (select 1 from public.customers c where c.id = customer_id));

drop policy if exists crm_scope on public.customer_tag_links;
create policy crm_scope on public.customer_tag_links as restrictive for all to authenticated
  using (organization_id in (select public.crm_all_org_ids()) or exists (select 1 from public.customers c where c.id = customer_id))
  with check (organization_id in (select public.crm_all_org_ids()) or exists (select 1 from public.customers c where c.id = customer_id));

-- -----------------------------------------------------------------------------
-- (1d) Atama kuralı (own / own_pool): danışman atamayı değiştiremez; yeni kayıt kendisine atanır.
-- ÇAĞIRAN yetkisiyle çalışır (security invoker): doğrudan istemci isteğinde current_user = authenticated; tanımlayıcı RPC'lerin
-- (devir, üstlenme, birleştirme, herkese açık form) içinde fonksiyon sahibidir ve kural uygulanmaz (RPC kendi yetkisini denetler).
-- -----------------------------------------------------------------------------
create or replace function public.crm_scope_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if current_user <> 'authenticated' or v_uid is null then
    return new;
  end if;
  if new.organization_id in (select public.crm_all_org_ids()) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.assigned_to is null then
      new.assigned_to := v_uid;
    elsif new.assigned_to <> v_uid then
      raise exception 'assignment_forbidden' using errcode = '42501',
        hint = 'Kaydı başka bir danışmana yalnız ofis sahibi ya da yöneticisi atayabilir.';
    end if;
  elsif new.assigned_to is distinct from old.assigned_to then
    raise exception 'assignment_forbidden' using errcode = '42501',
      hint = 'Atamayı yalnız ofis sahibi ya da yöneticisi değiştirebilir. Ortak havuzdaki talebi "Üstlen" ile alın.';
  end if;
  return new;
end;
$$;
revoke all on function public.crm_scope_guard() from public, anon;
grant execute on function public.crm_scope_guard() to authenticated;

drop trigger if exists ab_crm_scope_guard on public.customers;
create trigger ab_crm_scope_guard before insert or update of assigned_to on public.customers
  for each row execute function public.crm_scope_guard();
drop trigger if exists ab_crm_scope_guard on public.leads;
create trigger ab_crm_scope_guard before insert or update of assigned_to on public.leads
  for each row execute function public.crm_scope_guard();
drop trigger if exists ab_crm_scope_guard on public.appointments;
create trigger ab_crm_scope_guard before insert or update of assigned_to on public.appointments
  for each row execute function public.crm_scope_guard();

-- Sistem sütunları (anonimleştirme, birleştirme) yalnız tanımlayıcı fonksiyonlarla değişir: istemci anonymized_at / merged_into
-- yazarsa silme işlemi "zaten anonim" sanılıp atlanabilirdi.
create or replace function public.crm_customer_system_columns_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.anonymized_at is not null or new.merged_into is not null then
      raise exception 'forbidden' using errcode = '42501', hint = 'Anonimleştirme ve birleştirme yalnız ilgili işlemle yapılır.';
    end if;
  elsif new.anonymized_at is distinct from old.anonymized_at or new.merged_into is distinct from old.merged_into then
    raise exception 'forbidden' using errcode = '42501', hint = 'Anonimleştirme ve birleştirme yalnız ilgili işlemle yapılır.';
  end if;
  return new;
end;
$$;
revoke all on function public.crm_customer_system_columns_guard() from public, anon;
grant execute on function public.crm_customer_system_columns_guard() to authenticated;
drop trigger if exists ab_customer_system_columns on public.customers;
create trigger ab_customer_system_columns before insert or update on public.customers
  for each row execute function public.crm_customer_system_columns_guard();

-- Müşterinin sorumlu danışmanı da kurumun etkin üyesi olmalı (talep / randevuda P1 tetikleyicisi zaten var)
drop trigger if exists customers_assignee_guard on public.customers;
create trigger customers_assignee_guard before insert or update of assigned_to on public.customers
  for each row execute function public.crm_assignee_guard();

-- -----------------------------------------------------------------------------
-- (P2-0 uyumu) Düzenleme kilidi: devir (atama) ve arşiv kısıtlıda açık; aynı işlemde silme defterine yazılmış kurumun kişisel
-- veri temizliği kilide takılmaz. Gövdenin geri kalanı FM ile birebir aynı.
-- -----------------------------------------------------------------------------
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
  -- KVKK: anonimleştirme her aşamada açık. Deftere yalnız tanımlayıcı fonksiyonlar yazabilir (istemcinin INSERT yetkisi yok).
  if exists (select 1 from public.privacy_erasure_ledger pl
              where pl.txid = txid_current() and pl.created_at = now() and pl.organization_id = new.organization_id) then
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
  for each row execute function public.entitlement_edit_guard('deleted_at', 'deleted_by', 'updated_at', 'assigned_to', 'archived_at');
drop trigger if exists aa2_entitlement_edit_guard on public.appointments;
create trigger aa2_entitlement_edit_guard before update on public.appointments
  for each row execute function public.entitlement_edit_guard('status', 'cancelled_at', 'updated_at', 'assigned_to');

-- -----------------------------------------------------------------------------
-- (4) Kopya tespiti (ÇAĞIRAN yetkisiyle: yalnız görebildiği kayıtlar) ve güvenli birleştirme
-- -----------------------------------------------------------------------------
create or replace function public.crm_customer_duplicates(p_customer uuid)
returns table (id uuid, full_name text, reason text, created_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  with me as (
    select c.id, c.organization_id, c.phone_key, c.email from public.customers c where c.id = p_customer
  ),
  keys as (
    select 'phone' as k, me.phone_key as v from me where me.phone_key is not null
    union select 'email', me.email from me where me.email is not null
    union select case when cc.kind = 'email' then 'email' else 'phone' end, cc.value_key
      from public.customer_contacts cc, me where cc.customer_id = me.id and cc.value_key is not null
  ),
  hits as (
    select c.id, 'phone' as reason from public.customers c, me
     where c.organization_id = me.organization_id and c.phone_key in (select v from keys where k = 'phone')
    union
    select c.id, 'email' from public.customers c, me
     where c.organization_id = me.organization_id and c.email in (select v from keys where k = 'email')
    union
    select cc.customer_id, case when cc.kind = 'email' then 'email' else 'phone' end from public.customer_contacts cc, me
     where cc.organization_id = me.organization_id
       and cc.value_key in (select v from keys where k = case when cc.kind = 'email' then 'email' else 'phone' end)
  )
  select c.id, c.full_name, string_agg(distinct h.reason, ',' order by h.reason), c.created_at
    from hits h
    join public.customers c on c.id = h.id
   where c.id <> p_customer and c.deleted_at is null and c.anonymized_at is null
   group by c.id, c.full_name, c.created_at
   order by c.created_at
   limit 20;
$$;
revoke all on function public.crm_customer_duplicates(uuid) from public, anon;
grant execute on function public.crm_customer_duplicates(uuid) to authenticated;

create or replace function public.crm_merge_customers(p_keep uuid, p_merge uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  k public.customers;
  m public.customers;
  e record;
  v_leads integer;
  v_appts integer;
  v_cols integer;
begin
  if p_keep is null or p_merge is null or p_keep = p_merge then
    raise exception 'invalid_merge' using errcode = '22023';
  end if;
  -- Kilit sırası kimliğe göre: eşzamanlı ters birleştirme kilitlenmez
  perform 1 from public.customers c where c.id in (p_keep, p_merge) order by c.id for update;
  select * into k from public.customers c where c.id = p_keep;
  select * into m from public.customers c where c.id = p_merge;
  if k.id is null or m.id is null or k.organization_id <> m.organization_id then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not public.has_org_permission(k.organization_id, 'leads.delete') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if k.deleted_at is not null or m.deleted_at is not null or k.anonymized_at is not null or m.anonymized_at is not null then
    raise exception 'invalid_merge' using errcode = '22023', hint = 'Silinmiş ya da anonimleştirilmiş kayıt birleştirilemez.';
  end if;
  if coalesce((select ps.enforce_subscription_policy from public.platform_settings ps where ps.id), false) then
    select * into e from public.org_entitlement_core(k.organization_id);
    if not coalesce(e.can_write, false) then
      raise exception 'subscription_restricted' using errcode = 'P0001',
        hint = 'Abonelik kısıtlı: kayıt birleştirme kapalı. Görüntüleme, dışa aktarma ve kişisel veri silme açıktır.';
    end if;
  end if;

  update public.leads set customer_id = k.id where customer_id = m.id;
  get diagnostics v_leads = row_count;
  update public.appointments set customer_id = k.id where customer_id = m.id;
  get diagnostics v_appts = row_count;
  update public.collections set customer_id = k.id where customer_id = m.id;
  get diagnostics v_cols = row_count;

  -- Ek iletişim: tutulan kayıtta olmayanlar taşınır, kalanlar silinir; birleşenin ana telefonu / e-postası ek iletişim olur
  update public.customer_contacts cc set customer_id = k.id
   where cc.customer_id = m.id
     and not exists (select 1 from public.customer_contacts x where x.customer_id = k.id and x.kind = cc.kind and x.value_key = cc.value_key);
  delete from public.customer_contacts where customer_id = m.id;
  if m.phone is not null and m.phone_key is distinct from k.phone_key and k.phone is not null then
    insert into public.customer_contacts (organization_id, customer_id, kind, value, label)
    values (k.organization_id, k.id, 'phone', m.phone, 'Birleştirilen kayıttan') on conflict do nothing;
  end if;
  if m.email is not null and m.email is distinct from k.email and k.email is not null then
    insert into public.customer_contacts (organization_id, customer_id, kind, value, label)
    values (k.organization_id, k.id, 'email', m.email, 'Birleştirilen kayıttan') on conflict do nothing;
  end if;
  insert into public.customer_tag_links (customer_id, tag_id, organization_id)
  select k.id, l.tag_id, l.organization_id from public.customer_tag_links l where l.customer_id = m.id
  on conflict do nothing;
  delete from public.customer_tag_links where customer_id = m.id;

  update public.customers set
    phone = coalesce(k.phone, m.phone),
    email = coalesce(k.email, m.email),
    notes = case when m.notes is null then k.notes
                 when k.notes is null then m.notes
                 else left(k.notes || E'\n\n' || m.notes, 4000) end,
    kvkk_consent_at = case when k.kvkk_consent_at is null then m.kvkk_consent_at
                           when m.kvkk_consent_at is null then k.kvkk_consent_at
                           else least(k.kvkk_consent_at, m.kvkk_consent_at) end,
    assigned_to = coalesce(k.assigned_to, (select m2.user_id from public.organization_members m2
                                           where m2.organization_id = k.organization_id and m2.user_id = m.assigned_to and m2.status = 'active')),
    customer_type = coalesce(k.customer_type, m.customer_type),
    preferred_contact = coalesce(k.preferred_contact, m.preferred_contact),
    area = coalesce(k.area, m.area)
   where id = k.id;
  -- Birleşen kayıt: bilgileri tutulan kayda taşındı; kopyada kişisel veri BIRAKILMAZ (iskelet ve bağlantı kalır)
  update public.customers set merged_into = k.id, deleted_at = now(),
    full_name = 'Birleştirilen kayıt', phone = null, email = null, notes = null, area = null, preferred_contact = null,
    anonymized_at = now()
   where id = m.id;

  perform public.write_audit(k.organization_id, 'customer.merged', 'customer', k.id::text, null,
    jsonb_build_object('merged', m.id, 'leads', v_leads, 'appointments', v_appts, 'collections', v_cols));
  return jsonb_build_object('keep', k.id, 'merged', m.id, 'leads', v_leads, 'appointments', v_appts, 'collections', v_cols);
end;
$$;
revoke all on function public.crm_merge_customers(uuid, uuid) from public, anon;
grant execute on function public.crm_merge_customers(uuid, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- (5) Toplu devir ve havuzdan üstlenme
-- -----------------------------------------------------------------------------
create or replace function public.crm_transfer_ownership(p_org uuid, p_from uuid, p_to uuid, p_include_closed boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customers integer;
  v_leads integer;
  v_appts integer;
begin
  if p_org is null or p_from is null or p_from = p_to then
    raise exception 'invalid_transfer' using errcode = '22023';
  end if;
  if not public.has_org_permission(p_org, 'users.manage') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- Hedef kurumun etkin üyesi olmalı (crm_assignee_guard satır başına da denetler); kaynak eski üye de olabilir (ayrılan danışman)
  if p_to is not null and not exists (
    select 1 from public.organization_members m where m.organization_id = p_org and m.user_id = p_to and m.status = 'active'
  ) then
    raise exception 'assignee_not_member' using errcode = '42501';
  end if;
  -- Devir yalnız atamayı değiştirir; yeni kayıt açmaz (kısıtlı aşamada da açık: kayıtların güvenli yönetimi ve yetki iptali)
  update public.customers set assigned_to = p_to
   where organization_id = p_org and assigned_to = p_from and deleted_at is null;
  get diagnostics v_customers = row_count;
  update public.leads set assigned_to = p_to
   where organization_id = p_org and assigned_to = p_from and deleted_at is null
     and (p_include_closed or status not in ('closed', 'cancelled'));
  get diagnostics v_leads = row_count;
  update public.appointments set assigned_to = p_to
   where organization_id = p_org and assigned_to = p_from and (p_include_closed or status in ('requested', 'confirmed'));
  get diagnostics v_appts = row_count;
  perform public.write_audit(p_org, 'crm.transferred', 'organization_member', p_from::text, null,
    jsonb_build_object('to', p_to, 'customers', v_customers, 'leads', v_leads, 'appointments', v_appts));
  return jsonb_build_object('customers', v_customers, 'leads', v_leads, 'appointments', v_appts);
end;
$$;
revoke all on function public.crm_transfer_ownership(uuid, uuid, uuid, boolean) from public, anon;
grant execute on function public.crm_transfer_ownership(uuid, uuid, uuid, boolean) to authenticated;

create or replace function public.crm_claim_lead(p_lead uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_customer uuid;
  l public.leads;
  e record;
begin
  select * into l from public.leads x where x.id = p_lead;
  if l.id is null or v_uid is null or not public.has_org_permission(l.organization_id, 'leads.update') then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if public.crm_agent_scope(l.organization_id) <> 'own_pool'
     and l.organization_id not in (select public.crm_all_org_ids()) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if coalesce((select ps.enforce_subscription_policy from public.platform_settings ps where ps.id), false) then
    select * into e from public.org_entitlement_core(l.organization_id);
    if not coalesce(e.can_write, false) then
      raise exception 'subscription_restricted' using errcode = 'P0001',
        hint = 'Abonelik kısıtlı: havuzdan yeni talep üstlenilemez. Mevcut kayıtların devri açıktır.';
    end if;
  end if;
  -- Atomik: aynı talebi iki kişi aynı anda alamaz (ikinci güncelleme satır kilidini bekler, koşulu yeniden değerlendirir)
  update public.leads set assigned_to = v_uid
   where id = p_lead and assigned_to is null and deleted_at is null
  returning customer_id into v_customer;
  if v_customer is null then
    raise exception 'already_claimed' using errcode = 'P0001', hint = 'Bu talep başka bir danışman tarafından üstlenildi.';
  end if;
  update public.customers set assigned_to = v_uid where id = v_customer and assigned_to is null and deleted_at is null;
  return jsonb_build_object('lead', p_lead, 'assigned_to', v_uid);
end;
$$;
revoke all on function public.crm_claim_lead(uuid) from public, anon;
grant execute on function public.crm_claim_lead(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- (6) Kişisel veri: anonimleştirme, kalıcı silme, dışa aktarma, geri yükleme sonrası yeniden uygulama
-- -----------------------------------------------------------------------------
-- Çekirdek: yetki denetimi YAPMAZ (yalnız aşağıdaki fonksiyonlar ve service_role çağırır). Defter satırı önceden yazılmış olmalı.
create or replace function public._crm_anonymize_core(p_customer uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cols text[];
begin
  update public.customers set
    full_name = 'Anonim müşteri', phone = null, email = null, notes = null, area = null, preferred_contact = null,
    anonymized_at = coalesce(anonymized_at, now())
   where id = p_customer;
  -- Bu kayda birleştirilmiş eski kopyalar da (merge öncesi sürümden kalmış olabilir)
  update public.customers set full_name = 'Anonim müşteri', phone = null, email = null, notes = null, area = null,
    preferred_contact = null, anonymized_at = coalesce(anonymized_at, now())
   where merged_into = p_customer;
  delete from public.customer_contacts where customer_id = p_customer;
  delete from public.customer_tag_links where customer_id = p_customer;
  update public.leads set message = null, details = '{}'::jsonb, desired_location = null, ip_hash = null, user_agent = null
   where customer_id = p_customer;
  update public.lead_activities set body = null, metadata = '{}'::jsonb
   where lead_id in (select l.id from public.leads l where l.customer_id = p_customer);
  update public.appointments set note = null where customer_id = p_customer;
  select coalesce(array_agg(c.id::text), '{}') into v_cols from public.collections c where c.customer_id = p_customer;
  update public.collections set revoked_at = coalesce(revoked_at, now()), message = null, title = 'Anonimleştirilmiş seçki'
   where customer_id = p_customer;
  update public.collection_items set note = null
   where collection_id in (select c.id from public.collections c where c.customer_id = p_customer);
  -- Denetim kaydında seçki başlığı kişiyi tanıtabilir: etiket temizlenir (kayıt ve işlem türü kalır)
  update public.audit_logs set target_label = null where target_type = 'collection' and target_id = any (v_cols);
end;
$$;
revoke all on function public._crm_anonymize_core(uuid) from public, anon, authenticated;

create or replace function public._crm_purge_core(p_customer uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cols text[];
begin
  select coalesce(array_agg(c.id::text), '{}') into v_cols from public.collections c where c.customer_id = p_customer;
  delete from public.collections where customer_id = p_customer;
  update public.audit_logs set target_label = null where target_type = 'collection' and target_id = any (v_cols);
  -- Talepler, etkinlikler, randevular, ek iletişim ve etiket bağlantıları yabancı anahtarla (cascade) silinir;
  -- bu kayda birleştirilmiş eski kopyalar da silinir
  delete from public.customers where merged_into = p_customer;
  delete from public.customers where id = p_customer;
end;
$$;
revoke all on function public._crm_purge_core(uuid) from public, anon, authenticated;

create or replace function public.crm_anonymize_customer(p_customer uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.customers;
begin
  select * into c from public.customers x where x.id = p_customer for update;
  if c.id is null or not public.has_org_permission(c.organization_id, 'leads.delete') then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if c.anonymized_at is not null then
    return jsonb_build_object('customer', c.id, 'status', 'already_anonymized');
  end if;
  -- Defter önce: aynı işlemde düzenleme kilidi bu kurumun temizliğini engellemez (her aşamada açık)
  insert into public.privacy_erasure_ledger (organization_id, subject_type, subject_id, action, actor_id)
  values (c.organization_id, 'customer', c.id, 'anonymize', (select auth.uid()));
  perform public._crm_anonymize_core(c.id);
  perform public.write_audit(c.organization_id, 'customer.anonymized', 'customer', c.id::text, null, '{}'::jsonb);
  return jsonb_build_object('customer', c.id, 'status', 'anonymized');
end;
$$;
revoke all on function public.crm_anonymize_customer(uuid) from public, anon;
grant execute on function public.crm_anonymize_customer(uuid) to authenticated;

create or replace function public.crm_purge_customer(p_customer uuid, p_confirm text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.customers;
begin
  select * into c from public.customers x where x.id = p_customer for update;
  if c.id is null or not exists (
    select 1 from public.organization_members m
     where m.organization_id = c.organization_id and m.user_id = (select auth.uid()) and m.status = 'active' and m.role = 'owner'
  ) or not public.has_org_permission(c.organization_id, 'leads.delete') then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_confirm is distinct from 'KALICI SIL' then
    raise exception 'confirmation_required' using errcode = '22023', hint = 'Onay metni eşleşmiyor.';
  end if;
  insert into public.privacy_erasure_ledger (organization_id, subject_type, subject_id, action, actor_id)
  values (c.organization_id, 'customer', c.id, 'purge', (select auth.uid()));
  perform public._crm_purge_core(c.id);
  perform public.write_audit(c.organization_id, 'customer.purged', 'customer', c.id::text, null, '{}'::jsonb);
  return jsonb_build_object('customer', c.id, 'status', 'purged');
end;
$$;
revoke all on function public.crm_purge_customer(uuid, text) from public, anon;
grant execute on function public.crm_purge_customer(uuid, text) to authenticated;

-- Kişisel veri dışa aktarma: ÇAĞIRAN yetkisiyle (RLS ve görünürlük geçerli); yalnız data.export izni olanlar
create or replace function public.crm_customer_export(p_customer uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  c public.customers;
begin
  select * into c from public.customers x where x.id = p_customer;
  if c.id is null or not public.has_org_permission(c.organization_id, 'data.export') then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'format', 'karays.customer.v1',
    'exported_at', now(),
    'customer', jsonb_build_object(
      'id', c.id, 'full_name', c.full_name, 'phone', c.phone, 'email', c.email, 'notes', c.notes, 'source', c.source,
      'kvkk_consent_at', c.kvkk_consent_at, 'lifecycle_stage', c.lifecycle_stage, 'customer_type', c.customer_type,
      'preferred_contact', c.preferred_contact, 'area', c.area, 'created_at', c.created_at, 'archived_at', c.archived_at,
      'anonymized_at', c.anonymized_at),
    'contacts', coalesce((select jsonb_agg(jsonb_build_object('kind', x.kind, 'value', x.value, 'label', x.label, 'created_at', x.created_at) order by x.created_at)
                            from public.customer_contacts x where x.customer_id = c.id), '[]'::jsonb),
    'tags', coalesce((select jsonb_agg(t.name order by t.name) from public.customer_tag_links l join public.customer_tags t on t.id = l.tag_id
                       where l.customer_id = c.id), '[]'::jsonb),
    'leads', coalesce((select jsonb_agg(jsonb_build_object(
                         'id', l.id, 'status', l.status, 'source', l.source, 'intent', l.intent, 'message', l.message,
                         'budget_min', l.budget_min, 'budget_max', l.budget_max, 'currency', l.currency,
                         'desired_location', l.desired_location, 'details', l.details, 'created_at', l.created_at, 'closed_at', l.closed_at,
                         'activities', coalesce((select jsonb_agg(jsonb_build_object('kind', a.kind, 'body', a.body, 'created_at', a.created_at) order by a.created_at)
                                                   from public.lead_activities a where a.lead_id = l.id), '[]'::jsonb))
                         order by l.created_at)
                        from public.leads l where l.customer_id = c.id and l.deleted_at is null), '[]'::jsonb),
    'appointments', coalesce((select jsonb_agg(jsonb_build_object('scheduled_at', a.scheduled_at, 'status', a.status, 'note', a.note) order by a.scheduled_at)
                                from public.appointments a where a.customer_id = c.id), '[]'::jsonb),
    'collections', coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'created_at', x.created_at, 'revoked_at', x.revoked_at) order by x.created_at)
                               from public.collections x where x.customer_id = c.id), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.crm_customer_export(uuid) from public, anon;
grant execute on function public.crm_customer_export(uuid) to authenticated;

-- Yedekten geri yüklemeden sonra (runbook adımı): defterdeki işlemleri yeniden uygular. Yalnız service_role / postgres.
create or replace function public.privacy_reapply_erasures()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_anon integer := 0;
  v_purge integer := 0;
begin
  for r in select distinct on (pl.subject_id) pl.organization_id, pl.subject_id, pl.action
             from public.privacy_erasure_ledger pl
            where pl.subject_type = 'customer'
            order by pl.subject_id, (pl.action = 'purge') desc, pl.created_at desc
  loop
    if r.action = 'purge' and exists (select 1 from public.customers c where c.id = r.subject_id) then
      insert into public.privacy_erasure_ledger (organization_id, subject_type, subject_id, action)
      values (r.organization_id, 'customer', r.subject_id, 'purge');
      perform public._crm_purge_core(r.subject_id);
      v_purge := v_purge + 1;
    elsif r.action = 'anonymize' and exists (select 1 from public.customers c where c.id = r.subject_id and c.anonymized_at is null) then
      insert into public.privacy_erasure_ledger (organization_id, subject_type, subject_id, action)
      values (r.organization_id, 'customer', r.subject_id, 'anonymize');
      perform public._crm_anonymize_core(r.subject_id);
      v_anon := v_anon + 1;
    end if;
  end loop;
  return jsonb_build_object('anonymized', v_anon, 'purged', v_purge);
end;
$$;
revoke all on function public.privacy_reapply_erasures() from public, anon, authenticated;
grant execute on function public.privacy_reapply_erasures() to service_role;

notify pgrst, 'reload schema';
