-- =============================================================================
-- Yapılandırılmış müşteri talep kriterleri — 3/5 UYGULAMA: supabase/pending/20261222000001_search_criteria.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Yalnız yeni tablolar, fonksiyonlar ve customers.marketing_consent_at sütunu eklenir; mevcut müşteri ve talep verisi DEĞİŞMEZ
-- (serbest metin bütçe / konum alanları korunur, otomatik dönüştürme yok).
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 03_apply.sql
-- =============================================================================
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
  if to_regclass('public.pipeline_stages') is null or to_regprocedure('public.crm_customer_visible(uuid)') is null then
    raise exception 'DUR: ön koşul eksik — P2-B (sales_pipeline) ve P2-A canlıda olmalı';
  end if;
  if to_regprocedure('public.feature_write_guard()') is null or to_regprocedure('public.entitlement_write_guard()') is null then
    raise exception 'DUR: ön koşul eksik — P2-0 ve L canlıda olmalı';
  end if;
  -- PL/pgSQL gövdeleri oluşturulurken doğrulanmaz: çalışma anı bağımlılıkları burada denetlenir
  if not (to_regprocedure('public.has_org_permission(uuid,text)') is not null and to_regprocedure('public.crm_lead_visible(uuid)') is not null
            and to_regprocedure('public.org_entitlement_core(uuid)') is not null and to_regprocedure('public.org_has_feature_core(uuid,text)') is not null
            and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings'
                   and column_name in ('enforce_subscription_policy', 'enforce_feature_matrix')) = 2) then
    raise exception 'DUR: çalışma anı bağımlılığı eksik (has_org_permission / crm_lead_visible / org_entitlement_core / org_has_feature_core / platform_settings bayrakları)';
  end if;
end
$koruma$;

-- ---- 20261222000001_search_criteria ---------------------------------------------
create table if not exists public.search_criteria (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  lead_id uuid references public.leads (id) on delete set null,
  title text check (title is null or char_length(title) between 1 and 60),
  listing_type public.listing_type not null,
  category public.property_category,
  property_type_ids integer[],
  location_any boolean not null default false,
  budget_min numeric(14, 2) check (budget_min is null or (budget_min >= 0 and budget_min <> 'NaN')),
  budget_max numeric(14, 2) check (budget_max is null or (budget_max >= 0 and budget_max <> 'NaN')),
  currency text not null default 'TRY' check (currency in ('TRY', 'USD', 'EUR', 'GBP')),
  budget_any boolean not null default false,
  m2_min integer check (m2_min is null or m2_min between 0 and 10000000),
  m2_max integer check (m2_max is null or m2_max between 0 and 10000000),
  m2_any boolean not null default false,
  room_counts smallint[],
  required_feature_ids integer[] not null default '{}',
  preferred_feature_ids integer[] not null default '{}',
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  valid_until date,
  status text not null default 'active' check (status in ('active', 'on_hold', 'fulfilled', 'cancelled')),
  status_changed_at timestamptz not null default now(),
  notes text check (notes is null or char_length(notes) <= 1000),
  source text not null default 'panel' check (source in ('panel', 'web', 'lead')),
  request_id uuid,
  fingerprint text check (fingerprint is null or fingerprint ~ '^[0-9a-f]{32}$'),
  version integer not null default 1,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint search_criteria_budget_order check (budget_min is null or budget_max is null or budget_min <= budget_max),
  constraint search_criteria_m2_order check (m2_min is null or m2_max is null or m2_min <= m2_max),
  constraint search_criteria_budget_any check (not budget_any or (budget_min is null and budget_max is null)),
  constraint search_criteria_m2_any check (not m2_any or (m2_min is null and m2_max is null)),
  constraint search_criteria_types_len check (property_type_ids is null or cardinality(property_type_ids) <= 20),
  constraint search_criteria_rooms_len check (room_counts is null or cardinality(room_counts) <= 12),
  constraint search_criteria_features_len check (cardinality(required_feature_ids) <= 40 and cardinality(preferred_feature_ids) <= 40),
  constraint search_criteria_features_disjoint check (not (required_feature_ids && preferred_feature_ids))
);
create index if not exists search_criteria_customer_idx on public.search_criteria (customer_id, created_at desc);
create index if not exists search_criteria_org_status_idx on public.search_criteria (organization_id, status, listing_type);
create index if not exists search_criteria_lead_idx on public.search_criteria (lead_id) where lead_id is not null;
create unique index if not exists search_criteria_request_idx on public.search_criteria (organization_id, request_id) where request_id is not null;

create table if not exists public.search_criteria_locations (
  id bigint generated always as identity primary key,
  criteria_id uuid not null references public.search_criteria (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  city_id integer not null references public.cities (id),
  district_id integer references public.districts (id),
  neighborhood_id integer references public.neighborhoods (id),
  constraint search_criteria_locations_hierarchy check (neighborhood_id is null or district_id is not null)
);
create unique index if not exists search_criteria_locations_unique
  on public.search_criteria_locations (criteria_id, city_id, coalesce(district_id, 0), coalesce(neighborhood_id, 0));
create index if not exists search_criteria_locations_area_idx on public.search_criteria_locations (organization_id, city_id, district_id);

create table if not exists public.search_criteria_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  criteria_id uuid not null references public.search_criteria (id) on delete cascade,
  version integer not null,
  action text not null check (action in ('created', 'updated', 'status', 'merged', 'anonymized')),
  snapshot jsonb not null,
  changed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists search_criteria_events_criteria_idx on public.search_criteria_events (criteria_id, version desc);

-- -----------------------------------------------------------------------------
-- (2) Yapı kuralları (her yazım yolu için; tanımlayıcı: taksonomi okunur)
-- -----------------------------------------------------------------------------
create or replace function public.search_criteria_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_cats public.property_category[];
  v_n integer;
begin
  if tg_op = 'UPDATE' then
    if new.organization_id <> old.organization_id then
      raise exception 'organization_immutable' using errcode = '42501';
    end if;
    -- Müşteri yalnız birleştirmede (tetikleyici, istemci oturumu dışında) değişir
    if new.customer_id <> old.customer_id and coalesce(current_setting('karay.criteria_merge', true), '') <> 'on' then
      raise exception 'invalid_criteria' using errcode = '22023', hint = 'Kriterin müşterisi değiştirilemez.';
    end if;
    new.version := old.version + 1;
    new.updated_at := now();
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    new.source := old.source;
    new.request_id := old.request_id;
    new.fingerprint := old.fingerprint;
    if new.status is distinct from old.status then
      new.status_changed_at := now();
    else
      new.status_changed_at := old.status_changed_at;
    end if;
  else
    select c.organization_id into v_org from public.customers c where c.id = new.customer_id;
    if v_org is null then
      raise exception 'invalid_customer' using errcode = '23503';
    end if;
    new.organization_id := v_org;
    new.version := 1;
    new.status_changed_at := now();
    new.created_at := now();
    new.updated_at := now();
  end if;

  -- Talep bağlantısı: aynı ofis ve aynı müşteri
  if new.lead_id is not null and (tg_op = 'INSERT' or new.lead_id is distinct from old.lead_id or new.customer_id <> old.customer_id) then
    if not exists (select 1 from public.leads l where l.id = new.lead_id and l.organization_id = new.organization_id
                     and l.customer_id = new.customer_id) then
      raise exception 'cross_tenant_reference' using errcode = '42501', hint = 'Talep bu müşteriye ait değil.';
    end if;
  end if;

  -- Gayrimenkul türleri: mevcut taksonomi; kategoriyle tutarlı
  if new.property_type_ids is not null then
    select array_agg(distinct x order by x) into new.property_type_ids from unnest(new.property_type_ids) x where x is not null;
    new.property_type_ids := coalesce(new.property_type_ids, '{}');
    select count(*), array_agg(distinct pt.category) into v_n, v_cats
      from public.property_types pt where pt.id = any (new.property_type_ids);
    if v_n <> cardinality(new.property_type_ids) then
      raise exception 'invalid_criteria' using errcode = '22023', hint = 'Geçersiz gayrimenkul türü.';
    end if;
    if new.category is not null and cardinality(new.property_type_ids) > 0 and v_cats <> array[new.category] then
      raise exception 'invalid_criteria' using errcode = '22023', hint = 'Gayrimenkul türleri seçilen kategoriyle uyuşmuyor.';
    end if;
    if new.category is null and cardinality(coalesce(v_cats, '{}')) = 1 then
      new.category := v_cats[1];
    end if;
  end if;

  -- Oda sayısı yalnız konutta anlamlıdır (arsa / ticari / diğer ya da karışık türde kabul edilmez)
  if new.room_counts is not null then
    if new.category is distinct from 'konut' then
      raise exception 'invalid_criteria' using errcode = '22023', hint = 'Oda sayısı yalnız konut aramasında kullanılır.';
    end if;
    select coalesce(array_agg(distinct x order by x), '{}') into new.room_counts from unnest(new.room_counts) x where x is not null;
    if exists (select 1 from unnest(new.room_counts) x where x < 0 or x > 10) then
      raise exception 'invalid_criteria' using errcode = '22023', hint = 'Oda sayısı 0 ile 10 arasında olmalı (10 = 10 ve üzeri).';
    end if;
  end if;

  -- Özellikler: katalogda olmalı; tekrar yok
  select coalesce(array_agg(distinct x order by x), '{}') into new.required_feature_ids from unnest(new.required_feature_ids) x where x is not null;
  select coalesce(array_agg(distinct x order by x), '{}') into new.preferred_feature_ids from unnest(new.preferred_feature_ids) x where x is not null;
  if (select count(*) from public.features f where f.id = any (new.required_feature_ids || new.preferred_feature_ids))
     <> cardinality(new.required_feature_ids) + cardinality(new.preferred_feature_ids) then
    raise exception 'invalid_criteria' using errcode = '22023', hint = 'Geçersiz özellik ya da aynı özellik hem zorunlu hem tercih.';
  end if;

  if new.valid_until is not null and (tg_op = 'INSERT' or new.valid_until is distinct from old.valid_until)
     and (new.valid_until < current_date or new.valid_until > current_date + 730) then
    raise exception 'invalid_criteria' using errcode = '22023', hint = 'Geçerlilik tarihi bugünden sonra ve en fazla iki yıl içinde olmalı.';
  end if;
  new.title := nullif(btrim(new.title), '');
  new.notes := nullif(btrim(new.notes), '');
  return new;
end;
$$;
revoke all on function public.search_criteria_guard() from public, anon, authenticated;

drop trigger if exists a1_search_criteria_guard on public.search_criteria;
create trigger a1_search_criteria_guard before insert or update on public.search_criteria
  for each row execute function public.search_criteria_guard();

-- Abonelik (aa0) ve paket (aa1) yeni kayıtta; düzenleme kilidi (aa2) kısıtlıda yalnız durum değişikliğine izin verir
drop trigger if exists aa0_entitlement_guard on public.search_criteria;
create trigger aa0_entitlement_guard before insert on public.search_criteria
  for each row execute function public.entitlement_write_guard();
drop trigger if exists aa1_feature_guard on public.search_criteria;
create trigger aa1_feature_guard before insert on public.search_criteria
  for each row execute function public.feature_write_guard('crm.requests');
drop trigger if exists aa2_entitlement_edit_guard on public.search_criteria;
create trigger aa2_entitlement_edit_guard before update on public.search_criteria
  for each row execute function public.entitlement_edit_guard('status', 'status_changed_at', 'version', 'updated_at');

create or replace function public.search_criteria_location_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select s.organization_id into new.organization_id from public.search_criteria s where s.id = new.criteria_id;
  if new.organization_id is null then
    raise exception 'invalid_criteria' using errcode = '23503';
  end if;
  if new.district_id is not null and not exists (select 1 from public.districts d where d.id = new.district_id and d.city_id = new.city_id) then
    raise exception 'invalid_location' using errcode = '22023', hint = 'İlçe seçilen ile ait değil.';
  end if;
  if new.neighborhood_id is not null and not exists (select 1 from public.neighborhoods n where n.id = new.neighborhood_id and n.district_id = new.district_id) then
    raise exception 'invalid_location' using errcode = '22023', hint = 'Mahalle seçilen ilçeye ait değil.';
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.search_criteria_locations l where l.criteria_id = new.criteria_id) >= 20 then
    raise exception 'invalid_criteria' using errcode = '22023', hint = 'En fazla 20 konum seçilebilir.';
  end if;
  return new;
end;
$$;
revoke all on function public.search_criteria_location_guard() from public, anon, authenticated;

drop trigger if exists a1_search_criteria_location_guard on public.search_criteria_locations;
create trigger a1_search_criteria_location_guard before insert or update on public.search_criteria_locations
  for each row execute function public.search_criteria_location_guard();
drop trigger if exists aa0_entitlement_guard on public.search_criteria_locations;
create trigger aa0_entitlement_guard before insert on public.search_criteria_locations
  for each row execute function public.entitlement_write_guard();

-- -----------------------------------------------------------------------------
-- (3) Yetkiler ve görünürlük (istemci yalnız okur)
-- -----------------------------------------------------------------------------
alter table public.search_criteria enable row level security;
alter table public.search_criteria_locations enable row level security;
alter table public.search_criteria_events enable row level security;
revoke all on public.search_criteria, public.search_criteria_locations, public.search_criteria_events from anon, authenticated;
grant select on public.search_criteria, public.search_criteria_locations, public.search_criteria_events to authenticated;

drop policy if exists search_criteria_read on public.search_criteria;
create policy search_criteria_read on public.search_criteria for select to authenticated
  using (organization_id in (select public.user_org_ids('leads.read')));
drop policy if exists crm_scope on public.search_criteria;
create policy crm_scope on public.search_criteria as restrictive for all to authenticated
  using (organization_id in (select public.crm_all_org_ids()) or exists (select 1 from public.customers c where c.id = customer_id));

drop policy if exists search_criteria_locations_read on public.search_criteria_locations;
create policy search_criteria_locations_read on public.search_criteria_locations for select to authenticated
  using (organization_id in (select public.user_org_ids('leads.read')));
drop policy if exists crm_scope on public.search_criteria_locations;
create policy crm_scope on public.search_criteria_locations as restrictive for all to authenticated
  using (organization_id in (select public.crm_all_org_ids()) or exists (select 1 from public.search_criteria s where s.id = criteria_id));

drop policy if exists search_criteria_events_read on public.search_criteria_events;
create policy search_criteria_events_read on public.search_criteria_events for select to authenticated
  using (organization_id in (select public.user_org_ids('leads.read')));
drop policy if exists crm_scope on public.search_criteria_events;
create policy crm_scope on public.search_criteria_events as restrictive for all to authenticated
  using (organization_id in (select public.crm_all_org_ids()) or exists (select 1 from public.search_criteria s where s.id = criteria_id));

-- -----------------------------------------------------------------------------
-- (4) Yazım (tek nokta): JSON → satır + konumlar + geçmiş
-- -----------------------------------------------------------------------------
-- Anlık görüntü (geçmiş ve dışa aktarma)
create or replace function public._crm_criteria_snapshot(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select to_jsonb(s) - 'organization_id' - 'request_id' - 'fingerprint'
         || jsonb_build_object('locations', coalesce((
              select jsonb_agg(jsonb_build_object('city_id', l.city_id, 'district_id', l.district_id, 'neighborhood_id', l.neighborhood_id)
                               order by l.city_id, l.district_id nulls first, l.neighborhood_id nulls first)
                from public.search_criteria_locations l where l.criteria_id = s.id), '[]'::jsonb))
    from public.search_criteria s where s.id = p_id;
$$;
revoke all on function public._crm_criteria_snapshot(uuid) from public, anon, authenticated;

-- Tekrarlanan ziyaretçi gönderimi için içerik özeti (konum sırasından bağımsız)
create or replace function public._crm_criteria_fingerprint(p_data jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select md5(coalesce((select string_agg(e.key || '=' || e.value::text, '&' order by e.key)
                         from jsonb_each(p_data - 'locations' - 'notes' - 'title') e), '')
             || '|' || coalesce((select string_agg(x::text, ',' order by x::text) from jsonb_array_elements(p_data -> 'locations') x
                                  where jsonb_typeof(p_data -> 'locations') = 'array'), ''));
$$;
revoke all on function public._crm_criteria_fingerprint(jsonb) from public, anon, authenticated;

-- p_row: kimlik, müşteri, talep ve (güncellemede) mevcut değerler. JSON'daki anahtar yoksa değer korunur (güncelleme), yeni
-- kayıtta varsayılan kullanılır. Hatalı tür → invalid_criteria. Konumlar 'locations' anahtarı varsa tamamen yenilenir.
create or replace function public._crm_criteria_write(p_row public.search_criteria, p_data jsonb, p_source text, p_request uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.search_criteria := p_row;
  v_new boolean := p_row.id is null;
  v_loc jsonb;
  v_int_arr integer[];
  k text;
begin
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'invalid_criteria' using errcode = '22023';
  end if;
  if v_new then
    -- Satır değişkeni tablo varsayılanlarını almaz: yeni kayıtta açıkça
    r.location_any := false; r.currency := 'TRY'; r.budget_any := false; r.m2_any := false;
    r.required_feature_ids := '{}'; r.preferred_feature_ids := '{}'; r.priority := 'normal'; r.status := 'active';
  end if;
  -- Bilinmeyen anahtar reddedilir (istemci yanlış alanı sessizce kaybetmez)
  for k in select jsonb_object_keys(p_data) loop
    if k not in ('title', 'listing_type', 'category', 'property_type_ids', 'location_any', 'locations', 'budget_min', 'budget_max',
                 'currency', 'budget_any', 'm2_min', 'm2_max', 'm2_any', 'room_counts', 'required_feature_ids',
                 'preferred_feature_ids', 'priority', 'valid_until', 'notes') then
      raise exception 'invalid_criteria' using errcode = '22023', hint = 'Bilinmeyen alan: ' || k;
    end if;
  end loop;
  begin
    if p_data ? 'title' then r.title := p_data ->> 'title'; end if;
    if p_data ? 'listing_type' then r.listing_type := (p_data ->> 'listing_type')::public.listing_type; end if;
    if p_data ? 'category' then r.category := (p_data ->> 'category')::public.property_category; end if;
    if p_data ? 'property_type_ids' then
      r.property_type_ids := case when jsonb_typeof(p_data -> 'property_type_ids') = 'null' then null
                                  else (select coalesce(array_agg(x::integer), '{}') from jsonb_array_elements_text(p_data -> 'property_type_ids') x) end;
    end if;
    if p_data ? 'location_any' then r.location_any := coalesce((p_data ->> 'location_any')::boolean, false); end if;
    if p_data ? 'budget_min' then r.budget_min := (p_data ->> 'budget_min')::numeric; end if;
    if p_data ? 'budget_max' then r.budget_max := (p_data ->> 'budget_max')::numeric; end if;
    if p_data ? 'currency' then r.currency := coalesce(p_data ->> 'currency', 'TRY'); end if;
    if p_data ? 'budget_any' then r.budget_any := coalesce((p_data ->> 'budget_any')::boolean, false); end if;
    if p_data ? 'm2_min' then r.m2_min := (p_data ->> 'm2_min')::integer; end if;
    if p_data ? 'm2_max' then r.m2_max := (p_data ->> 'm2_max')::integer; end if;
    if p_data ? 'm2_any' then r.m2_any := coalesce((p_data ->> 'm2_any')::boolean, false); end if;
    if p_data ? 'room_counts' then
      r.room_counts := case when jsonb_typeof(p_data -> 'room_counts') = 'null' then null
                            else (select coalesce(array_agg(x::smallint), '{}') from jsonb_array_elements_text(p_data -> 'room_counts') x) end;
    end if;
    if p_data ? 'required_feature_ids' then
      r.required_feature_ids := (select coalesce(array_agg(x::integer), '{}') from jsonb_array_elements_text(coalesce(nullif(p_data -> 'required_feature_ids', 'null'::jsonb), '[]')) x);
    end if;
    if p_data ? 'preferred_feature_ids' then
      r.preferred_feature_ids := (select coalesce(array_agg(x::integer), '{}') from jsonb_array_elements_text(coalesce(nullif(p_data -> 'preferred_feature_ids', 'null'::jsonb), '[]')) x);
    end if;
    if p_data ? 'priority' then r.priority := coalesce(p_data ->> 'priority', 'normal'); end if;
    if p_data ? 'valid_until' then r.valid_until := (p_data ->> 'valid_until')::date; end if;
    if p_data ? 'notes' then r.notes := p_data ->> 'notes'; end if;
  exception when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow
              or invalid_datetime_format or cannot_coerce or invalid_parameter_value then
    raise exception 'invalid_criteria' using errcode = '22023', hint = 'Geçersiz değer.';
  end;
  if r.listing_type is null then
    raise exception 'invalid_criteria' using errcode = '22023', hint = 'Satılık ya da kiralık seçin.';
  end if;
  if r.budget_min = 'NaN'::numeric or r.budget_max = 'NaN'::numeric then
    raise exception 'invalid_criteria' using errcode = '22023', hint = 'Geçersiz değer.';
  end if;
  -- Aynı yükte hem sınır hem "fark etmez" çelişkidir. Yükte yalnız sınır gelirse "fark etmez" kalkar; yalnız "fark etmez"
  -- gelirse sınırlar temizlenir. (Değer sessizce kaybolmaz; "fark etmez" ile değer ayrımı korunur.)
  if (p_data ->> 'budget_min' is not null or p_data ->> 'budget_max' is not null) then
    if coalesce((p_data ->> 'budget_any')::boolean, false) then
      raise exception 'invalid_criteria' using errcode = '22023', hint = 'Bütçe için hem aralık hem "fark etmez" seçilemez.';
    end if;
    r.budget_any := false;
  end if;
  if (p_data ->> 'm2_min' is not null or p_data ->> 'm2_max' is not null) then
    if coalesce((p_data ->> 'm2_any')::boolean, false) then
      raise exception 'invalid_criteria' using errcode = '22023', hint = 'Alan için hem aralık hem "fark etmez" seçilemez.';
    end if;
    r.m2_any := false;
  end if;
  if r.budget_any then r.budget_min := null; r.budget_max := null; end if;
  if r.m2_any then r.m2_min := null; r.m2_max := null; end if;

  if p_data ? 'locations' then
    v_loc := p_data -> 'locations';
    if jsonb_typeof(v_loc) not in ('array', 'null') or (jsonb_typeof(v_loc) = 'array' and jsonb_array_length(v_loc) > 20) then
      raise exception 'invalid_criteria' using errcode = '22023', hint = 'En fazla 20 konum seçilebilir.';
    end if;
    if jsonb_typeof(v_loc) = 'array' and jsonb_array_length(v_loc) > 0 then
      if coalesce((p_data ->> 'location_any')::boolean, false) then
        raise exception 'invalid_criteria' using errcode = '22023', hint = 'Konum için hem seçim hem "fark etmez" yapılamaz.';
      end if;
      r.location_any := false;
    end if;
  end if;

  begin
    if v_new then
      r.id := gen_random_uuid();
      r.source := p_source;
      r.request_id := p_request;
      r.created_by := (select auth.uid());
      insert into public.search_criteria select r.*;
    else
      update public.search_criteria s set
        title = r.title, listing_type = r.listing_type, category = r.category, property_type_ids = r.property_type_ids,
        location_any = r.location_any, budget_min = r.budget_min, budget_max = r.budget_max, currency = r.currency,
        budget_any = r.budget_any, m2_min = r.m2_min, m2_max = r.m2_max, m2_any = r.m2_any, room_counts = r.room_counts,
        required_feature_ids = r.required_feature_ids, preferred_feature_ids = r.preferred_feature_ids, priority = r.priority,
        valid_until = r.valid_until, notes = r.notes, lead_id = r.lead_id
       where s.id = r.id;
    end if;

    if r.location_any then
      -- "Fark etmez": konum listesi ile birlikte bulunamaz (eşleştirici iki çelişkili bilgi görmesin)
      delete from public.search_criteria_locations where criteria_id = r.id;
    elsif p_data ? 'locations' then
      delete from public.search_criteria_locations where criteria_id = r.id;
      if jsonb_typeof(v_loc) = 'array' then
        insert into public.search_criteria_locations (criteria_id, organization_id, city_id, district_id, neighborhood_id)
        select distinct r.id, r.organization_id, (x ->> 'city_id')::integer, (x ->> 'district_id')::integer, (x ->> 'neighborhood_id')::integer
          from jsonb_array_elements(v_loc) x;
      end if;
    end if;
  exception
    when check_violation then
      raise exception 'invalid_criteria' using errcode = '22023', hint = 'Aralık ya da değer geçersiz (en az değer en çoktan büyük olamaz).';
    when not_null_violation or foreign_key_violation then
      raise exception 'invalid_location' using errcode = '22023', hint = 'Geçersiz konum.';
    when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'invalid_criteria' using errcode = '22023', hint = 'Geçersiz değer.';
  end;

  insert into public.search_criteria_events (organization_id, criteria_id, version, action, snapshot, changed_by)
  select s.organization_id, s.id, s.version, case when v_new then 'created' else 'updated' end,
         public._crm_criteria_snapshot(s.id), (select auth.uid())
    from public.search_criteria s where s.id = r.id;
  return r.id;
end;
$$;
revoke all on function public._crm_criteria_write(public.search_criteria, jsonb, text, uuid) from public, anon, authenticated;

-- Panel: oluştur (p_id null) ya da güncelle (sürümle). Yetki: leads.create / leads.update + P2-A görünürlüğü. Aynı istek
-- kimliğiyle tekrar gelen oluşturma ikinci kayıt üretmez.
create or replace function public.crm_save_criteria(p_id uuid, p_customer uuid, p_lead uuid, p_version integer, p_request uuid, p_data jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.customers;
  r public.search_criteria;
  v_id uuid;
  v_existing uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_id is null then
    -- Paylaşımlı kilit: oluşturma, eşzamanlı birleştirme / anonimleştirme ile yarışmaz (takip tetikleyicisinden sonra yeni
    -- satır kalmaz)
    select * into c from public.customers x where x.id = p_customer for share;
    if c.id is null or not public.has_org_permission(c.organization_id, 'leads.create') or not public.crm_customer_visible(c.id) then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    if c.deleted_at is not null or c.anonymized_at is not null then
      raise exception 'invalid_criteria' using errcode = '22023', hint = 'Silinmiş ya da anonimleştirilmiş müşteriye kriter eklenemez.';
    end if;
    if p_lead is not null and not public.crm_lead_visible(p_lead) then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    if p_request is not null then
      -- Aynı istek kimliğiyle eşzamanlı iki çağrı sıraya girer; ikincisi ilk kaydı "duplicate" olarak görür
      perform pg_advisory_xact_lock(hashtextextended(c.organization_id::text || ':' || p_request::text, 0));
      select s.id into v_existing from public.search_criteria s
       where s.organization_id = c.organization_id and s.request_id = p_request and s.customer_id = c.id;
      if v_existing is not null then
        select * into r from public.search_criteria s where s.id = v_existing;
        return jsonb_build_object('id', r.id, 'version', r.version, 'status', 'duplicate');
      end if;
    end if;
    r.customer_id := c.id;
    r.organization_id := c.organization_id;
    r.lead_id := p_lead;
    v_id := public._crm_criteria_write(r, p_data, case when p_lead is null then 'panel' else 'lead' end, p_request);
  else
    select * into r from public.search_criteria s where s.id = p_id for update;
    if r.id is null or not public.has_org_permission(r.organization_id, 'leads.update') or not public.crm_customer_visible(r.customer_id) then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    if p_version is null or r.version <> p_version then
      raise exception 'version_conflict' using errcode = 'P0001', hint = 'Kriter siz açtıktan sonra değişti. Sayfa yenilendi; tekrar deneyin.';
    end if;
    select * into c from public.customers x where x.id = r.customer_id;
    if c.deleted_at is not null or c.anonymized_at is not null then
      raise exception 'invalid_criteria' using errcode = '22023', hint = 'Silinmiş ya da anonimleştirilmiş müşterinin kriteri düzenlenemez.';
    end if;
    -- Düzenleme de paket ve abonelik denetimli (konum silme gibi yalnız alt tabloyu değiştiren düzenleme kilidi atlayamaz)
    if coalesce((select ps.enforce_feature_matrix from public.platform_settings ps where ps.id), false)
       and not public.org_has_feature_core(r.organization_id, 'crm.requests') then
      raise exception 'plan_feature_missing' using errcode = 'P0001', hint = 'Bu özellik paketinizde bulunmuyor.';
    end if;
    if coalesce((select ps.enforce_subscription_policy from public.platform_settings ps where ps.id), false)
       and not coalesce((select e.can_write from public.org_entitlement_core(r.organization_id) e), false) then
      raise exception 'subscription_restricted' using errcode = 'P0001', hint = 'Abonelik kısıtlı: kriter düzenlenemez. Durumu değiştirebilir (iptal, karşılandı) ve dışa aktarabilirsiniz.';
    end if;
    v_id := public._crm_criteria_write(r, p_data, r.source, null);
  end if;
  select * into r from public.search_criteria s where s.id = v_id;
  return jsonb_build_object('id', r.id, 'version', r.version, 'status', case when p_id is null then 'created' else 'updated' end);
end;
$$;
revoke all on function public.crm_save_criteria(uuid, uuid, uuid, integer, uuid, jsonb) from public, anon;
grant execute on function public.crm_save_criteria(uuid, uuid, uuid, integer, uuid, jsonb) to authenticated;

-- Durum: aktif / beklemede / karşılandı / iptal (kısıtlı abonelikte de açık: veri yönetimi)
create or replace function public.crm_set_criteria_status(p_id uuid, p_version integer, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.search_criteria;
begin
  if (select auth.uid()) is null or p_status not in ('active', 'on_hold', 'fulfilled', 'cancelled') then
    raise exception 'invalid_criteria' using errcode = '22023';
  end if;
  select * into r from public.search_criteria s where s.id = p_id for update;
  if r.id is null or not public.has_org_permission(r.organization_id, 'leads.update') or not public.crm_customer_visible(r.customer_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_version is null or r.version <> p_version then
    raise exception 'version_conflict' using errcode = 'P0001', hint = 'Kriter siz açtıktan sonra değişti. Sayfa yenilendi; tekrar deneyin.';
  end if;
  if r.status = p_status then
    return jsonb_build_object('id', r.id, 'version', r.version, 'status', 'unchanged');
  end if;
  -- Yeniden etkinleştirme yeni ticari faaliyettir: kısıtlı abonelikte kapalı
  if p_status = 'active' and coalesce((select ps.enforce_subscription_policy from public.platform_settings ps where ps.id), false)
     and not coalesce((select e.can_write from public.org_entitlement_core(r.organization_id) e), false) then
    raise exception 'subscription_restricted' using errcode = 'P0001', hint = 'Abonelik kısıtlı: kriter yeniden etkinleştirilemez.';
  end if;
  -- Silinmiş / anonimleştirilmiş müşterinin kriteri yeniden açılamaz (kapatmak serbest)
  if p_status in ('active', 'on_hold')
     and exists (select 1 from public.customers x where x.id = r.customer_id and (x.deleted_at is not null or x.anonymized_at is not null)) then
    raise exception 'invalid_criteria' using errcode = '22023', hint = 'Silinmiş ya da anonimleştirilmiş müşterinin kriteri yeniden açılamaz.';
  end if;
  update public.search_criteria set status = p_status where id = r.id;
  insert into public.search_criteria_events (organization_id, criteria_id, version, action, snapshot, changed_by)
  select s.organization_id, s.id, s.version, 'status', public._crm_criteria_snapshot(s.id), (select auth.uid())
    from public.search_criteria s where s.id = r.id;
  select * into r from public.search_criteria s where s.id = p_id;
  return jsonb_build_object('id', r.id, 'version', r.version, 'status', 'updated');
end;
$$;
revoke all on function public.crm_set_criteria_status(uuid, integer, text) from public, anon;
grant execute on function public.crm_set_criteria_status(uuid, integer, text) to authenticated;

-- -----------------------------------------------------------------------------
-- (5) Ziyaretçi formu (yalnız service_role; kurum sunucuda alan adından belirlenir)
-- -----------------------------------------------------------------------------
-- Dönüş: {lead_id, created}. Tekrar eden gönderim (aynı istek / 24 saatte aynı kişi + aynı kriter) yeni kayıt ve bildirim üretmez.
drop function if exists public.submit_search_request(uuid, text, text, text, text, jsonb, boolean, boolean, uuid, text, text);
create or replace function public.submit_search_request(
  p_org uuid, p_full_name text, p_phone text, p_email text, p_message text, p_criteria jsonb,
  p_kvkk_consent boolean, p_marketing_consent boolean, p_request uuid, p_ip_hash text, p_user_agent text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lead uuid;
  v_customer uuid;
  v_fp text;
  v_phone_key text := nullif(right(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 10), '');
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_intent public.lead_intent;
  v_existing boolean := false;
  r public.search_criteria;
begin
  if p_request is null or p_criteria is null or jsonb_typeof(p_criteria) <> 'object' then
    raise exception 'invalid_criteria' using errcode = '22023';
  end if;
  -- Hız sınırı tekrar yolunda da (aynı isteğin sınırsız yeniden gönderimi ücretsiz olmasın); eşikler submit_lead ile aynı
  if p_ip_hash is not null
     and ((select count(*) from public.leads where organization_id = p_org and ip_hash = p_ip_hash and created_at > now() - interval '10 minutes') >= 3
       or (select count(*) from public.leads where organization_id = p_org and ip_hash = p_ip_hash and created_at > now() - interval '24 hours') >= 10) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  -- Eşzamanlı tekrarlar sıraya girer: aynı istek kimliği ve aynı kişi (telefon / e-posta) için tek oturum ilerler
  perform pg_advisory_xact_lock(hashtextextended(p_org::text || ':' || p_request::text, 0));
  perform pg_advisory_xact_lock(hashtextextended(p_org::text || ':sr:' || coalesce(v_phone_key, v_email, ''), 0));
  -- Aynı istek (çift tıklama, ağ tekrarı): ilk kayıt döner
  select s.lead_id into v_lead from public.search_criteria s where s.organization_id = p_org and s.request_id = p_request;
  if found then
    return jsonb_build_object('lead_id', v_lead, 'created', false);
  end if;
  -- Aynı kişi aynı kriteri 24 saat içinde tekrar gönderirse yeni kayıt açılmaz
  v_fp := public._crm_criteria_fingerprint(p_criteria);
  if v_phone_key is not null then
    select c.id into v_customer from public.customers c
     where c.organization_id = p_org and c.phone_key = v_phone_key and c.deleted_at is null order by c.created_at limit 1;
  end if;
  if v_customer is null and v_email is not null then
    select c.id into v_customer from public.customers c
     where c.organization_id = p_org and c.email = v_email and c.deleted_at is null order by c.created_at limit 1;
  end if;
  if v_customer is not null then
    select s.lead_id into v_lead from public.search_criteria s
     where s.customer_id = v_customer and s.source = 'web' and s.fingerprint = v_fp and s.created_at > now() - interval '24 hours'
     limit 1;
    if v_lead is not null then
      return jsonb_build_object('lead_id', v_lead, 'created', false);
    end if;
  end if;

  v_intent := case p_criteria ->> 'listing_type' when 'rent' then 'rent'::public.lead_intent else 'buy'::public.lead_intent end;
  -- Mevcut güvenli akış: KVKK onayı, etkin kurum, iletişim bilgisi, hız sınırı, müşteri eşleştirme, abonelik (aa0)
  v_lead := public.submit_lead(p_org, p_full_name, p_phone, p_email, p_message, null::uuid, 'website'::public.lead_source, v_intent,
                               jsonb_build_object('search_request', true), null::timestamptz, p_kvkk_consent, p_ip_hash, p_user_agent);
  select l.customer_id into v_customer from public.leads l where l.id = v_lead;
  -- Müşteri bu işlemde mi oluştu? (created_at varsayılanı işlem zamanıdır; submit_lead'in kendi eşleştirmesini de kapsar)
  v_existing := not exists (select 1 from public.customers c where c.id = v_customer and c.created_at = now());
  -- Pazarlama izni yalnız bu gönderimle oluşan müşteriye yazılır. Mevcut müşteride (telefon / e-posta eşleşmesi kimliği
  -- kanıtlamaz) yalnız talep ayrıntısına "istendi" notu düşer; ofis kişiyle doğrular.
  if p_marketing_consent is true then
    if v_existing then
      update public.leads set details = details || jsonb_build_object('marketing_consent_requested', true) where id = v_lead;
    else
      update public.customers set marketing_consent_at = coalesce(marketing_consent_at, now()) where id = v_customer;
    end if;
  end if;
  r.customer_id := v_customer;
  r.organization_id := p_org;
  r.lead_id := v_lead;
  r.fingerprint := v_fp;
  perform public._crm_criteria_write(r, p_criteria - 'notes' - 'title', 'web', p_request);
  return jsonb_build_object('lead_id', v_lead, 'created', true);
end;
$$;
revoke all on function public.submit_search_request(uuid, text, text, text, text, jsonb, boolean, boolean, uuid, text, text) from public, anon, authenticated;
grant execute on function public.submit_search_request(uuid, text, text, text, text, jsonb, boolean, boolean, uuid, text, text) to service_role;

-- -----------------------------------------------------------------------------
-- (6) Müşteri birleştirme ve anonimleştirme ile uyum (P2-A fonksiyonları değişmez)
-- -----------------------------------------------------------------------------
create or replace function public.customers_search_criteria_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  if new.merged_into is not null and old.merged_into is null then
    -- Birleştirme: kriterler (ve geçmişi) tutulan kayda taşınır
    perform set_config('karay.criteria_merge', 'on', true);
    with m as (update public.search_criteria set customer_id = new.merged_into where customer_id = new.id returning id)
    select coalesce(array_agg(id), '{}') into v_ids from m;
    perform set_config('karay.criteria_merge', '', true);
    insert into public.search_criteria_events (organization_id, criteria_id, version, action, snapshot, changed_by)
    select s.organization_id, s.id, s.version, 'merged', public._crm_criteria_snapshot(s.id), (select auth.uid())
      from public.search_criteria s where s.id = any (v_ids);
  elsif new.anonymized_at is not null and old.anonymized_at is null then
    -- Anonimleştirme: serbest metin silinir (kişiyi tanıtabilir); yapılandırılmış tercihler kalır, kriter iptal edilir
    update public.search_criteria set title = null, notes = null,
           status = case when status in ('active', 'on_hold') then 'cancelled' else status end
     where customer_id = new.id;
    update public.search_criteria_events ev set snapshot = ev.snapshot - 'title' - 'notes'
     where ev.criteria_id in (select s.id from public.search_criteria s where s.customer_id = new.id);
    insert into public.search_criteria_events (organization_id, criteria_id, version, action, snapshot, changed_by)
    select s.organization_id, s.id, s.version, 'anonymized', public._crm_criteria_snapshot(s.id) - 'title' - 'notes', (select auth.uid())
      from public.search_criteria s where s.customer_id = new.id;
  end if;
  return null;
end;
$$;
revoke all on function public.customers_search_criteria_follow() from public, anon, authenticated;

drop trigger if exists customers_search_criteria_follow on public.customers;
create trigger customers_search_criteria_follow after update of merged_into, anonymized_at on public.customers
  for each row execute function public.customers_search_criteria_follow();

-- Pazarlama izni hizmet talebinden ayrıdır: yalnız açık onayla (ziyaretçi formundaki ayrı kutu) yazılır. Sütun ekleme
-- (boş, varsayılansız: yalnız katalog değişikliği) en sona konur; customers üzerindeki özel kilit işlem sonuna kadar kısa kalır.
alter table public.customers add column if not exists marketing_consent_at timestamptz;

-- Anonimleştirilen (birleştirmede arşivlenen kayıt dahil) müşterinin pazarlama izni silinir. İzin birleştirmede tutulan
-- kayda taşınmaz: izin kişinin o kayıtta verdiği açık onaydır; gerekirse ofis yeniden alır (güvenli yön).
-- Ad sırası: aa2 (düzenleme kilidi) sonrasında çalışır.
create or replace function public.customers_search_criteria_consent()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.anonymized_at is not null and old.anonymized_at is null then
    new.marketing_consent_at := null;
  end if;
  return new;
end;
$$;
revoke all on function public.customers_search_criteria_consent() from public, anon, authenticated;
drop trigger if exists customers_search_criteria_consent on public.customers;
create trigger customers_search_criteria_consent before update of anonymized_at on public.customers
  for each row execute function public.customers_search_criteria_consent();

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('search_criteria', 'search_criteria_locations', 'search_criteria_events') and c.relrowsecurity) <> 3
     or not (exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'a1_search_criteria_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'search_criteria') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'aa0_entitlement_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'search_criteria') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'aa1_feature_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'search_criteria') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'aa2_entitlement_edit_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'search_criteria') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'a1_search_criteria_location_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'search_criteria_locations') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'customers_search_criteria_follow' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'customers') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'customers_search_criteria_consent' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'customers') and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'customers' and column_name = 'marketing_consent_at') = 1)
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public._crm_criteria_write(public.search_criteria,jsonb,text,uuid)')) is distinct from 'b2d06978ff19da986439c73e4b785b57'
     or not (not has_table_privilege('authenticated', 'public.search_criteria', 'insert') and not has_table_privilege('authenticated', 'public.search_criteria', 'update')
                and not has_table_privilege('authenticated', 'public.search_criteria_locations', 'insert') and not has_table_privilege('authenticated', 'public.search_criteria_events', 'insert')
                and not has_function_privilege('anon', 'public.submit_search_request(uuid,text,text,text,text,jsonb,boolean,boolean,uuid,text,text)', 'execute')
                and not has_function_privilege('authenticated', 'public.submit_search_request(uuid,text,text,text,text,jsonb,boolean,boolean,uuid,text,text)', 'execute')
                and has_function_privilege('authenticated', 'public.crm_save_criteria(uuid,uuid,uuid,integer,uuid,jsonb)', 'execute')) then
    raise exception 'KONTROL: tablolar, tetikleyiciler, fonksiyon gövdesi ya da yetkiler beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

-- Sonuç (Supabase SQL Editor ön analizi yeni tabloyu reddettiği için çalışma anında okunur)
select coalesce((select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.search_criteria', false, false, '') columns n text path 'n') x limit 1), 0) as kriter_sayisi,
       (select count(*) from public.customers) as musteri_sayisi;
