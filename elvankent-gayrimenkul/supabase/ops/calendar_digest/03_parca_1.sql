-- P2-C2 03 · PARÇA 1/2 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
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
  if to_regclass('public.tasks') is null then
    raise exception 'DUR: ön koşul eksik — P2-C1 (tasks_today) canlıda olmalı';
  end if;
  if to_regclass('public.digest_prefs') is not null and to_regclass('public.digest_runs') is null then
    raise exception 'DUR: digest_prefs adlı başka bir tablo var';
  end if;
  if not (to_regclass('public.tasks') is not null and to_regprocedure('public.crm_task_org_ids(boolean)') is not null
            and to_regprocedure('public.crm_local_date(timestamp with time zone)') is not null and to_regprocedure('public.has_org_permission(uuid,text)') is not null
            and to_regprocedure('public.crm_all_org_ids()') is not null and to_regprocedure('public.crm_pool_org_ids()') is not null
            and to_regprocedure('public.member_org_ids()') is not null and to_regprocedure('public.org_feature_set_core(uuid)') is not null
            and to_regprocedure('public.org_has_feature_core(uuid,text)') is not null and to_regclass('public.org_feature_grants') is not null
            and exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'email_confirmed_at')) then
    raise exception 'DUR: çalışma anı bağımlılığı eksik';
  end if;
end
$koruma$;

-- -----------------------------------------------------------------------------
-- (1) Paket hakkı (sahip kararı: Profesyonel + Kurumsal)
-- -----------------------------------------------------------------------------
insert into public.feature_catalog (key, label, kind) values
  ('notify.morning_digest', 'Sabah özeti e-postası', 'plan')
on conflict (key) do nothing;

insert into public.plan_features (plan_id, feature_key)
select m.plan_id, m.feature_key
  from (values ('profesyonel', 'notify.morning_digest'), ('kurumsal', 'notify.morning_digest')) as m (plan_id, feature_key)
  join public.plans p on p.id = m.plan_id
on conflict (plan_id, feature_key) do nothing;

-- -----------------------------------------------------------------------------
-- (2) Tablolar — oluşturuldukları anda kilitlenir (bölünmüş kurulumda da açık kalmaz)
-- -----------------------------------------------------------------------------
create table if not exists public.digest_prefs (
  user_id uuid not null references auth.users (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  morning_digest boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, organization_id)
);
create index if not exists digest_prefs_org_idx on public.digest_prefs (organization_id);
create index if not exists digest_prefs_on_idx on public.digest_prefs (organization_id, user_id) where morning_digest;

create table if not exists public.digest_runs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  local_date date not null,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'skipped', 'expired')),
  attempts smallint not null default 0 check (attempts between 0 and 3),
  error_code text check (error_code is null or error_code ~ '^[a-z0-9_]{1,40}$'),
  counts jsonb check (counts is null or jsonb_typeof(counts) = 'object'),
  claimed_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint digest_runs_sent check ((status = 'sent') = (sent_at is not null))
);
create unique index if not exists digest_runs_once_idx on public.digest_runs (user_id, organization_id, local_date);
create index if not exists digest_runs_date_idx on public.digest_runs (local_date, status);
create index if not exists digest_runs_org_idx on public.digest_runs (organization_id);

alter table public.digest_prefs enable row level security;
alter table public.digest_runs enable row level security;
revoke all on public.digest_prefs, public.digest_runs from anon, authenticated;
grant select on public.digest_prefs to authenticated;

drop policy if exists digest_prefs_own on public.digest_prefs;
create policy digest_prefs_own on public.digest_prefs for select to authenticated
  using (user_id = (select auth.uid()) and organization_id in (select public.member_org_ids()));

-- -----------------------------------------------------------------------------
-- (3) Uygunluk (tek yer): her talep ve her denemede yeniden denetlenir
-- -----------------------------------------------------------------------------
create or replace function public.digest_eligible(p_user uuid, p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    exists (select 1 from public.digest_prefs d where d.user_id = p_user and d.organization_id = p_org and d.morning_digest)
    and exists (select 1 from public.organization_members m
                 where m.user_id = p_user and m.organization_id = p_org and m.status = 'active')
    and exists (select 1 from public.organizations o where o.id = p_org and o.status = 'active')
    and exists (select 1 from auth.users u
                 where u.id = p_user and u.email is not null and u.email_confirmed_at is not null
                   and (u.banned_until is null or u.banned_until < now()) and u.deleted_at is null)
    -- Paket + etkin abonelik (yazılır küme); demo ofise gerçek e-posta yok
    and public.org_has_feature_core(p_org, 'notify.morning_digest')
    and not exists (select 1 from public.org_feature_set_core(p_org) f where f.feature_key = 'org.demo'),
  false);
$$;
revoke all on function public.digest_eligible(uuid, uuid) from public, anon, authenticated;
grant execute on function public.digest_eligible(uuid, uuid) to service_role;

-- -----------------------------------------------------------------------------
-- (4) Tercih: aç / kapat (yalnız kendisi; açmak paket ister, kapatmak her zaman serbest)
-- -----------------------------------------------------------------------------
create or replace function public.crm_set_morning_digest(p_org uuid, p_enabled boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or p_org is null or p_enabled is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- Kapatma her zaman serbest (üyeliği kaldırılmış olsa bile kendi tercihini siler; yeniden eklenince kapalı başlar)
  if not p_enabled then
    delete from public.digest_prefs d where d.user_id = v_uid and d.organization_id = p_org;
    return false;
  end if;
  if not exists (select 1 from public.organization_members m
                  where m.user_id = v_uid and m.organization_id = p_org and m.status = 'active') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_enabled and not public.org_has_feature_core(p_org, 'notify.morning_digest') then
    raise exception 'plan_feature_missing' using errcode = '42501', hint = 'Sabah özeti Profesyonel ve Kurumsal paketlerde.';
  end if;
  insert into public.digest_prefs (user_id, organization_id, morning_digest, updated_at)
  values (v_uid, p_org, p_enabled, now())
  on conflict (user_id, organization_id) do update set morning_digest = excluded.morning_digest, updated_at = now();
  return p_enabled;
end;
$$;
revoke all on function public.crm_set_morning_digest(uuid, boolean) from public, anon;
grant execute on function public.crm_set_morning_digest(uuid, boolean) to authenticated;

commit;
select 'PARÇA 1/2 TAMAM' as durum;
