-- P3-2 03 · PARÇA 1/6 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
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
  if not (to_regprocedure('public.crm_match_for_criteria(uuid,boolean)') is not null and to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)') is not null and to_regclass('public.notifications') is not null and to_regprocedure('public.crm_task_org_ids(boolean)') is not null and to_regprocedure('public.org_feature_set_core(uuid)') is not null and to_regprocedure('public.org_entitlement_core(uuid)') is not null and to_regprocedure('public.crm_customer_visible(uuid)') is not null) then
    raise exception 'DUR: ön koşul eksik — önce match_core (P3-1), tasks_today, customer_management, subscription_entitlements, feature_matrix';
  end if;
end
$koruma$;

create table if not exists public.match_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  criteria_id uuid not null references public.search_criteria (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  state text not null default 'active' check (state in ('active', 'stale')),
  status text not null default 'new' check (status in ('new', 'forwarded', 'dismissed')),
  status_by uuid references auth.users (id) on delete set null,
  status_at timestamptz,
  first_matched_at timestamptz not null default now(),
  last_matched_at timestamptz not null default now(),
  stale_at timestamptz,
  reappeared_at timestamptz,
  price_at_match numeric,
  currency_at_match text,
  version integer not null default 1,
  constraint match_events_pair unique (criteria_id, property_id)
);
create index if not exists match_events_org_idx on public.match_events (organization_id, state, status);
create index if not exists match_events_recent_idx on public.match_events (organization_id, (coalesce(reappeared_at, first_matched_at)) desc) where state = 'active';
create index if not exists match_events_property_idx on public.match_events (property_id);
create index if not exists match_events_status_by_idx on public.match_events (status_by) where status_by is not null;

create table if not exists public.match_event_history (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  match_event_id uuid not null references public.match_events (id) on delete cascade,
  status text not null check (status in ('new', 'forwarded', 'dismissed')),
  actor_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists match_event_history_event_idx on public.match_event_history (match_event_id, created_at);
create index if not exists match_event_history_org_idx on public.match_event_history (organization_id);
create index if not exists match_event_history_actor_idx on public.match_event_history (actor_id) where actor_id is not null;

create table if not exists public.match_refresh_failures (
  id bigint generated always as identity primary key,
  organization_id uuid references public.organizations (id) on delete cascade,
  occurred_at timestamptz not null default now(),
  sqlstate text not null check (char_length(sqlstate) <= 5)
);
create index if not exists match_refresh_failures_org_idx on public.match_refresh_failures (organization_id, occurred_at desc);

alter table public.match_events enable row level security;
alter table public.match_event_history enable row level security;
alter table public.match_refresh_failures enable row level security;
revoke all on public.match_events, public.match_event_history, public.match_refresh_failures from anon, authenticated;

-- Bildirim türü: match_new (mevcut türler aynen)
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('task_assigned', 'task_due', 'task_overdue', 'task_reminder', 'lead_assigned', 'appointment_assigned', 'match_new'));

-- -----------------------------------------------------------------------------
-- (2) Paket kümesi ve ortak kural kapısı
-- -----------------------------------------------------------------------------
-- Çağıranın MATCH kullanabildiği kurumlar. p_write=false: okunur (tam, ek süre, kısıtlı; askı hariç); p_write=true:
-- yazılabilir (paket yazılabilir VE abonelik tam / ek süre — kısıtlı ofis işaret koyamaz, sahip kararı 4). Politikada küme olarak sorgu başına bir kez hesaplanır.
create or replace function public.crm_match_org_ids(p_write boolean default false)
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
                  where f.feature_key = 'match.core' and (not coalesce(p_write, false) or f.writable))
     and coalesce((select e.phase from public.org_entitlement_core(m.organization_id) e), 'suspended')
         in (case when coalesce(p_write, false) then 'full' else 'restricted' end, 'full', 'grace');
$$;
revoke all on function public.crm_match_org_ids(boolean) from public, anon;
grant execute on function public.crm_match_org_ids(boolean) to authenticated;


commit;
select 'PARÇA 1/6 TAMAM' as durum;
