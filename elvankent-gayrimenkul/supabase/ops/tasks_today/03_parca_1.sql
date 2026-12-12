-- P2-C1 03 · PARÇA 1/5 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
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
  if to_regclass('public.search_criteria') is null or to_regclass('public.pipeline_stages') is null or to_regprocedure('public.crm_customer_visible(uuid)') is null then
    raise exception 'DUR: ön koşul eksik — P2-D, P2-B ve P2-A canlıda olmalı';
  end if;
  if to_regprocedure('public.feature_write_guard()') is null or to_regprocedure('public.entitlement_write_guard()') is null then
    raise exception 'DUR: ön koşul eksik — P2-0 ve L canlıda olmalı';
  end if;
  if to_regclass('public.notifications') is not null and to_regclass('public.tasks') is null then
    raise exception 'DUR: notifications adlı başka bir tablo var';
  end if;
  -- PL/pgSQL gövdeleri oluşturulurken doğrulanmaz: çalışma anı bağımlılıkları burada denetlenir
  if not (to_regprocedure('public.has_org_permission(uuid,text)') is not null and to_regprocedure('public.crm_lead_visible(uuid)') is not null
            and to_regprocedure('public.crm_customer_visible(uuid)') is not null and to_regprocedure('public.crm_all_org_ids()') is not null
            and to_regprocedure('public.crm_pool_org_ids()') is not null and to_regprocedure('public.member_org_ids()') is not null
            and to_regprocedure('public.user_org_ids(text)') is not null and to_regprocedure('public.org_feature_set_core(uuid)') is not null
            and to_regprocedure('public.org_entitlement_core(uuid)') is not null and to_regprocedure('public.entitlement_edit_guard()') is not null
            and to_regprocedure('public.crm_transfer_ownership(uuid,uuid,uuid,boolean)') is not null
            and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings'
                   and column_name in ('enforce_subscription_policy', 'enforce_feature_matrix')) = 2) then
    raise exception 'DUR: çalışma anı bağımlılığı eksik (görünürlük / paket kümesi / abonelik / devir fonksiyonları)';
  end if;
end
$koruma$;

create or replace function public.crm_local_date(p_at timestamptz)
returns date
language sql
stable
set search_path = ''
as $$
  select (p_at at time zone 'Europe/Istanbul')::date;
$$;
grant execute on function public.crm_local_date(timestamptz) to authenticated, service_role;

-- Çağıranın görev modülünü kullanabildiği kurumlar. p_write=false: okunur paket kümesi (süresi biten Profesyonel de okur);
-- p_write=true: yazılabilir küme (etkin abonelik + paket). Sorgu başına bir kez hesaplanır (politikada küme olarak).
create or replace function public.crm_task_org_ids(p_write boolean default false)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
    from public.organization_members m
   where m.user_id = (select auth.uid())
     and m.status = 'active'
     and exists (select 1 from public.org_feature_set_core(m.organization_id) f
                  where f.feature_key = 'crm.tasks' and (not coalesce(p_write, false) or f.writable));
$$;
revoke all on function public.crm_task_org_ids(boolean) from public, anon;
grant execute on function public.crm_task_org_ids(boolean) to authenticated;

-- Atanabilir mi: kurumun etkin üyesi ve müşteri / talep okuyabiliyor (izleyici de dahil olabilir: leads.read)
create or replace function public.crm_task_assignable(p_org uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user is not null and exists (
    select 1 from public.organization_members m
     where m.organization_id = p_org and m.user_id = p_user and m.status = 'active');
$$;
revoke all on function public.crm_task_assignable(uuid, uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- (2) Tablolar
-- -----------------------------------------------------------------------------
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  notes text check (notes is null or char_length(notes) <= 2000),
  due_at timestamptz,
  all_day boolean not null default false,
  remind_at timestamptz,
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  status text not null default 'open' check (status in ('open', 'done', 'cancelled')),
  status_changed_at timestamptz not null default now(),
  assigned_to uuid references auth.users (id) on delete set null,
  customer_id uuid references public.customers (id) on delete cascade,
  lead_id uuid references public.leads (id) on delete set null,
  property_id uuid references public.properties (id) on delete set null,
  appointment_id uuid references public.appointments (id) on delete set null,
  completed_at timestamptz,
  completed_by uuid references auth.users (id) on delete set null,
  request_id uuid,
  version integer not null default 1,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tasks_all_day_needs_due check (not all_day or due_at is not null),
  constraint tasks_done_consistent check ((status = 'done') = (completed_at is not null)),
  constraint tasks_remind_window check (remind_at is null or due_at is null or remind_at <= due_at + interval '2 days')
);
create index if not exists tasks_org_status_due_idx on public.tasks (organization_id, status, due_at);
create index if not exists tasks_assignee_open_idx on public.tasks (assigned_to, due_at) where status = 'open';
create index if not exists tasks_customer_idx on public.tasks (customer_id) where customer_id is not null;
create index if not exists tasks_lead_idx on public.tasks (lead_id) where lead_id is not null;
create index if not exists tasks_property_idx on public.tasks (property_id) where property_id is not null;
create index if not exists tasks_appointment_idx on public.tasks (appointment_id) where appointment_id is not null;
create index if not exists tasks_created_by_idx on public.tasks (created_by);
create unique index if not exists tasks_request_idx on public.tasks (organization_id, created_by, request_id) where request_id is not null;

create table if not exists public.task_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  task_id uuid not null references public.tasks (id) on delete cascade,
  version integer not null,
  action text not null check (action in ('created', 'updated', 'completed', 'reopened', 'cancelled', 'transferred', 'merged', 'anonymized')),
  -- Yalnız değişen alan adları ve yapısal değerler (durum, öncelik, sorumlu, tarih); başlık ve not metni YOK
  changes jsonb not null default '{}'::jsonb check (jsonb_typeof(changes) = 'object'),
  changed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists task_events_task_version_idx on public.task_events (task_id, version);
create index if not exists task_events_changed_by_idx on public.task_events (changed_by);

create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('task_assigned', 'task_due', 'task_overdue', 'task_reminder', 'lead_assigned', 'appointment_assigned')),
  entity_id uuid not null,
  dedupe_key text not null check (char_length(dedupe_key) <= 160),
  actor_id uuid references auth.users (id) on delete set null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists notifications_dedupe_idx on public.notifications (user_id, dedupe_key);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_entity_idx on public.notifications (entity_id);
-- Yabancı anahtar taramaları (kullanıcı / kurum silinirken sıralı tarama olmasın)
create index if not exists tasks_assigned_to_idx on public.tasks (assigned_to) where assigned_to is not null;
create index if not exists tasks_completed_by_idx on public.tasks (completed_by) where completed_by is not null;
create index if not exists task_events_org_idx on public.task_events (organization_id);
create index if not exists notifications_org_idx on public.notifications (organization_id);
create index if not exists notifications_actor_idx on public.notifications (actor_id) where actor_id is not null;

-- Tablolar oluşturulur oluşturulmaz kilitlenir: RLS açık + istemci yazımı yok (politika gelene dek kimse okuyamaz).
-- Telefon için bölünmüş kurulumda 1. parça tek başına bırakılsa bile tablolar açık kalmaz.
alter table public.tasks enable row level security;
alter table public.task_events enable row level security;
alter table public.notifications enable row level security;
revoke all on public.tasks, public.task_events, public.notifications from anon, authenticated;

commit;
select 'PARÇA 1/5 TAMAM' as durum;
