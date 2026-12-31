-- =============================================================================
-- Konum kayıt türleri (supabase/pending/20270616000004_location_places.sql, KY) — 3/5 UYGULAMA
--
-- Tek işlem. Hata olursa hiçbir şey değişmez. Yeniden çalışırsa bir şey eklemez.
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
declare
  surum text;
begin
  if to_regprocedure('public.karay_schema_version()') is null then
    raise exception 'DUR: karay_schema_version() yok; şema eski';
  end if;
  execute 'select public.karay_schema_version()' into surum;
  if surum < '20261018000001' then
    raise exception 'DUR: şema sürümü % eski', surum;
  end if;
  if to_regclass('public.location_data_log') is null then
    raise exception 'DUR: önce location_data runbook''u (KV)';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'neighborhoods' and cmd <> 'SELECT') then
    raise exception 'DUR: önce tenant_hardening runbook''u (ortak listeye ekleme izni duruyor)';
  end if;
end
$koruma$;

create temporary table ky_once on commit drop as
select (select count(*)::text || ' · ' || md5(coalesce(string_agg(concat_ws('|', n.id, n.district_id, n.name, n.slug, coalesce(n.latitude::text, ''), coalesce(n.longitude::text, '')), ',' order by n.id), '')) from public.neighborhoods n) as mahalle, (select count(*)::text || ' · ' || md5(coalesce(string_agg(concat_ws('|', x.id, x.city_id, coalesce(x.district_id, 0), coalesce(x.neighborhood_id, 0)), ',' order by x.id), '')) from public.properties x) as ilan, (select count(*)::text || ' · ' || md5(coalesce(string_agg(concat_ws('|', x.id, x.city_id, coalesce(x.district_id, 0), coalesce(x.neighborhood_id, 0)), ',' order by x.id), '')) from public.search_criteria_locations x) as olcut, (select count(*)::text || ' · ' || md5(coalesce(string_agg(concat_ws('|', x.id, x.city_id, coalesce(x.district_id, 0), coalesce(x.neighborhood_id, 0)), ',' order by x.id), '')) from public.region_pages x) as bolge;

-- ---- 20270616000004_location_places ------------------------------------------------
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

-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not exists (select 1 from ky_once o where o.mahalle = (select count(*)::text || ' · ' || md5(coalesce(string_agg(concat_ws('|', n.id, n.district_id, n.name, n.slug, coalesce(n.latitude::text, ''), coalesce(n.longitude::text, '')), ',' order by n.id), '')) from public.neighborhoods n) and o.ilan = (select count(*)::text || ' · ' || md5(coalesce(string_agg(concat_ws('|', x.id, x.city_id, coalesce(x.district_id, 0), coalesce(x.neighborhood_id, 0)), ',' order by x.id), '')) from public.properties x) and o.olcut = (select count(*)::text || ' · ' || md5(coalesce(string_agg(concat_ws('|', x.id, x.city_id, coalesce(x.district_id, 0), coalesce(x.neighborhood_id, 0)), ',' order by x.id), '')) from public.search_criteria_locations x) and o.bolge = (select count(*)::text || ' · ' || md5(coalesce(string_agg(concat_ws('|', x.id, x.city_id, coalesce(x.district_id, 0), coalesce(x.neighborhood_id, 0)), ',' order by x.id), '')) from public.region_pages x)) then
    raise exception 'KONTROL: mahalle kaydı ya da konum bağı değişti; işlem geri alınıyor';
  end if;
  if (select count(*) from public.neighborhoods where kind = 'semt') <> 1 then
    raise exception 'KONTROL: semt sayısı beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

select (select count(*) from public.neighborhoods) as mahalle, (select count(*) from public.neighborhoods where kind = 'semt') as semt;
