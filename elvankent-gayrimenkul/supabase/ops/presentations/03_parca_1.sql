-- P4-1 03 · PARÇA 1/5 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
declare surum text;
begin
  if to_regprocedure('public.karay_schema_version()') is null then
    raise exception 'DUR: karay_schema_version() yok (önceki migration''lar eksik)';
  end if;
  if to_regprocedure('public.listing_closed_visible(date,timestamp with time zone)') is not null then
    raise exception 'DUR: listing_fields kurulu — bu dosya onun sunum kuralını eski tanıma döndürür; önce listing_fields/05';
  end if;
  execute 'select public.karay_schema_version()' into surum;
  if surum is null or surum < '20261018000001' then
    raise exception 'DUR: şema sürümü % — en az 20261018000001 gerekir', surum;
  end if;
  if not (to_regclass('public.match_events') is not null and to_regprocedure('public.crm_match_org_ids(boolean)') is not null and to_regclass('public.notifications') is not null and to_regprocedure('public.crm_task_org_ids(boolean)') is not null and to_regprocedure('public.crm_local_date(timestamptz)') is not null and to_regprocedure('public.org_feature_set_core(uuid)') is not null and to_regprocedure('public.org_entitlement_core(uuid)') is not null and to_regprocedure('public.user_org_ids(text)') is not null and to_regprocedure('public.active_org_ids()') is not null and to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamptz,boolean,text,text)') is not null and to_regclass('public.collections') is not null and to_regclass('public.collection_items') is not null and exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.customers') and a.attname = 'anonymized_at' and not a.attisdropped)) then
    raise exception 'DUR: ön koşul eksik — önce match_events (P3-2), tasks_today, customer_management, subscription_entitlements, feature_matrix';
  end if;
end
$koruma$;

alter table public.collections
  add column if not exists token_hash bytea,
  add column if not exists source text not null default 'manual',
  add column if not exists legacy_grace_until timestamptz,
  add column if not exists first_opened_at timestamptz,
  add column if not exists appt_requests integer not null default 0;
alter table public.collections alter column token drop not null;
alter table public.collections drop constraint if exists collections_source_check;
alter table public.collections add constraint collections_source_check check (source in ('manual', 'match'));
alter table public.collections drop constraint if exists collections_appt_requests_check;
alter table public.collections add constraint collections_appt_requests_check check (appt_requests >= 0);
create unique index if not exists collections_token_hash_uq on public.collections (token_hash);

create table if not exists public.collection_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  collection_id uuid not null references public.collections (id) on delete cascade,
  -- İlan kalıcı silinirse kaydı da silinir (SET NULL, günlük tekillik dizininde sıfır kimlikte çakışma üretirdi)
  property_id uuid references public.properties (id) on delete cascade,
  kind text not null check (kind in ('open', 'view_property', 'like', 'not_interested', 'clear', 'appointment_request')),
  visitor_key bytea not null check (octet_length(visitor_key) = 32),
  event_day date not null,
  created_at timestamptz not null default now()
);
create unique index if not exists collection_events_daily_uq
  on public.collection_events (collection_id, coalesce(property_id, '00000000-0000-0000-0000-000000000000'::uuid), kind, visitor_key, event_day)
  where kind in ('open', 'view_property');
create index if not exists collection_events_collection_idx on public.collection_events (collection_id, created_at desc);
create index if not exists collection_events_org_idx on public.collection_events (organization_id);
create index if not exists collection_events_property_idx on public.collection_events (property_id) where property_id is not null;
create index if not exists collection_events_day_idx on public.collection_events (event_day);

create table if not exists public.collection_feedback (
  collection_id uuid not null references public.collections (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  reaction text not null check (reaction in ('like', 'not_interested')),
  updated_at timestamptz not null default now(),
  primary key (collection_id, property_id)
);
create index if not exists collection_feedback_org_idx on public.collection_feedback (organization_id);
create index if not exists collection_feedback_property_idx on public.collection_feedback (property_id);

create table if not exists public.collection_appointment_requests (
  id uuid primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  collection_id uuid not null references public.collections (id) on delete cascade,
  -- İlan kalıcı silinirse kaydı da silinir (SET NULL, günlük tekillik dizininde sıfır kimlikte çakışma üretirdi)
  property_id uuid references public.properties (id) on delete cascade,
  contact_key bytea not null check (octet_length(contact_key) = 32),
  lead_id uuid references public.leads (id) on delete set null,
  event_day date not null,
  created_at timestamptz not null default now()
);
create unique index if not exists collection_appt_semantic_uq
  on public.collection_appointment_requests (collection_id, coalesce(property_id, '00000000-0000-0000-0000-000000000000'::uuid), contact_key, event_day);
create index if not exists collection_appt_org_idx on public.collection_appointment_requests (organization_id);
create index if not exists collection_appt_property_idx on public.collection_appointment_requests (property_id) where property_id is not null;
create index if not exists collection_appt_lead_idx on public.collection_appointment_requests (lead_id) where lead_id is not null;

-- Hız sınırı sayacı (dakikalık pencere). Kişisel veri yok: kova = sha256(anahtar özeti + ziyaretçi özeti).
create table if not exists public.collection_rate (
  bucket bytea not null,
  window_start timestamptz not null,
  hits integer not null default 1,
  primary key (bucket, window_start)
);
create index if not exists collection_rate_window_idx on public.collection_rate (window_start);

alter table public.collection_events enable row level security;
alter table public.collection_feedback enable row level security;
alter table public.collection_appointment_requests enable row level security;
alter table public.collection_rate enable row level security;
revoke all on public.collection_events, public.collection_feedback, public.collection_appointment_requests, public.collection_rate
  from anon, authenticated;

-- Bildirim türleri: collection_opened, collection_appointment (mevcut türler aynen)
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('task_assigned', 'task_due', 'task_overdue', 'task_reminder', 'lead_assigned', 'appointment_assigned', 'match_new',
                  'collection_opened', 'collection_appointment'));


commit;
select 'PARÇA 1/5 TAMAM' as durum;
