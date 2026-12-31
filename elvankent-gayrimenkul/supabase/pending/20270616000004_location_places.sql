-- =============================================================================
-- Konum kayıt türleri (KY) — BEKLEYEN: canlıya kendiliğinden uygulanmaz; runbook supabase/ops/location_places
--
-- * Mahalle kaydına tür (mahalle, köy, semt); Elvankent semt olarak işaretlenir, kimliği ve bağları aynı kalır.
-- * Resmî mahalleye bağlı semt adları (boş gelir) ve ofisin "mahallem listede yok" bildirimleri.
-- Yeni il, ilçe ya da mahalle EKLEMEZ; ilan, müşteri ölçütü ve bölge sayfası bağları değişmez.
--
-- Bağımlılık: 20261124000001_tenant_hardening (üyenin ortak listeye ekleme izni kalkmış olmalı) ve 20270616000001_location_data.
--
-- GERİ DÖNÜŞ:
--   drop table if exists public.missing_neighborhood_reports;
--   drop function if exists public.missing_neighborhood_reports_guard();
--   drop table if exists public.neighborhood_aliases;
--   alter table public.neighborhoods drop column if exists kind;
-- =============================================================================

-- 1) Kayıt türü: mahalle, köy ya da semt
alter table public.neighborhoods add column if not exists kind text not null default 'mahalle';
do $tur$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.neighborhoods'::regclass and conname = 'neighborhoods_kind_check') then
    alter table public.neighborhoods add constraint neighborhoods_kind_check check (kind in ('mahalle', 'koy', 'semt'));
  end if;
end
$tur$;
update public.neighborhoods n set kind = 'semt'
  from public.districts d join public.cities c on c.id = d.city_id
 where d.id = n.district_id and c.slug = 'ankara' and d.slug = 'etimesgut' and n.slug = 'elvankent' and n.kind = 'mahalle';

-- 2) Resmî mahalleye bağlı semt adları: herkes okur, yalnız sunucu yazar
create table if not exists public.neighborhood_aliases (
  id integer generated always as identity primary key,
  neighborhood_id integer not null references public.neighborhoods (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  created_at timestamptz not null default now(),
  constraint neighborhood_aliases_slug_key unique (neighborhood_id, slug)
);
alter table public.neighborhood_aliases enable row level security;
revoke all on public.neighborhood_aliases from public, anon, authenticated;
revoke all on sequence public.neighborhood_aliases_id_seq from public, anon, authenticated;
grant select on public.neighborhood_aliases to anon, authenticated;
grant all on public.neighborhood_aliases to service_role;
drop policy if exists neighborhood_aliases_read on public.neighborhood_aliases;
create policy neighborhood_aliases_read on public.neighborhood_aliases for select to anon, authenticated using (true);

-- 3) "Mahallem listede yok" bildirimleri: ofisin kendi kaydı; ortak listeye eklenmez
create table if not exists public.missing_neighborhood_reports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  district_id integer not null references public.districts (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  property_id uuid references public.properties (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint missing_neighborhood_reports_key unique (organization_id, district_id, slug)
);
create index if not exists missing_neighborhood_reports_property_idx on public.missing_neighborhood_reports (property_id) where property_id is not null;
alter table public.missing_neighborhood_reports enable row level security;
revoke all on public.missing_neighborhood_reports from public, anon, authenticated;
grant select, insert on public.missing_neighborhood_reports to authenticated;
grant all on public.missing_neighborhood_reports to service_role;
drop policy if exists missing_neighborhood_reports_read on public.missing_neighborhood_reports;
create policy missing_neighborhood_reports_read on public.missing_neighborhood_reports for select to authenticated
  using (organization_id in (select public.user_org_ids('properties.read')));
drop policy if exists missing_neighborhood_reports_insert on public.missing_neighborhood_reports;
create policy missing_neighborhood_reports_insert on public.missing_neighborhood_reports for insert to authenticated
  with check (organization_id in (select public.user_org_ids('properties.update')));

create or replace function public.missing_neighborhood_reports_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.property_id is not null
     and not exists (select 1 from public.properties p where p.id = new.property_id and p.organization_id = new.organization_id) then
    raise exception 'missing_neighborhood_property_mismatch' using errcode = '23503';
  end if;
  -- Panelden gelen kayıtta kimlik ve zaman istemciden alınmaz; ofis başına günde en çok 50
  if (select auth.uid()) is not null then
    new.created_by := (select auth.uid());
    new.created_at := now();
    perform pg_advisory_xact_lock(hashtextextended('karays.missing_neighborhood:' || new.organization_id::text, 0));
    if (select count(*) from public.missing_neighborhood_reports r
         where r.organization_id = new.organization_id and r.created_at > now() - interval '1 day') >= 50 then
      raise exception 'rate_limited' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.missing_neighborhood_reports_guard() from public, anon, authenticated;
drop trigger if exists missing_neighborhood_reports_guard on public.missing_neighborhood_reports;
create trigger missing_neighborhood_reports_guard before insert on public.missing_neighborhood_reports
  for each row execute function public.missing_neighborhood_reports_guard();
