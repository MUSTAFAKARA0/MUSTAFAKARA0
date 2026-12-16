-- P5-1 DR 03 · PARÇA 1/3 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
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
  if to_regclass('public.search_criteria_events') is null then
    raise exception 'DUR: ön koşul eksik — önce search_criteria (P2-D) runbook''u';
  end if;
  if to_regprocedure('public._crm_an_window(uuid,date,date,timestamp with time zone,text)') is null then
    raise exception 'DUR: ön koşul eksik — önce crm_analytics (P2-E) runbook''u';
  end if;
  if not (to_regclass('public.search_criteria') is not null and to_regclass('public.search_criteria_locations') is not null
            and to_regclass('public.search_criteria_events') is not null
            and to_regprocedure('public._crm_an_window(uuid,date,date,timestamp with time zone,text)') is not null
            and to_regprocedure('public._crm_an_stat(double precision[])') is not null
            and to_regprocedure('public.crm_local_date(timestamp with time zone)') is not null and to_regprocedure('public.org_feature_set(uuid)') is not null
            and to_regprocedure('public.org_entitlement(uuid)') is not null and to_regprocedure('public.has_org_permission(uuid,text)') is not null
            and to_regclass('public.feature_catalog') is not null and to_regclass('public.plan_features') is not null and to_regclass('public.org_feature_grants') is not null
            and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'customers' and column_name = 'merged_into')) then
    raise exception 'DUR: çalışma anı bağımlılığı eksik';
  end if;
  if (exists (select 1 from public.feature_catalog where key = 'analytics.demand')
             and (to_regprocedure('public.crm_radar(uuid,jsonb)') is null
                  or not exists (select 1 from public.feature_catalog where key = 'analytics.demand' and label = 'Talep Radar: bölgesel talep analizi' and kind = 'plan'))) then
    raise exception 'DUR: analytics.demand başka amaçla kullanılıyor';
  end if;
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_crm_radar_gate', '_crm_radar_cell', '_crm_radar_filters', '_crm_radar_bands', '_crm_radar_items', '_crm_radar_active', 'crm_radar', 'crm_radar_trend')
                   and p.oid not in (coalesce(to_regprocedure('public._crm_radar_gate(uuid)')::oid, 0), coalesce(to_regprocedure('public._crm_radar_cell(bigint,bigint)')::oid, 0), coalesce(to_regprocedure('public._crm_radar_filters(jsonb)')::oid, 0), coalesce(to_regprocedure('public._crm_radar_bands(numeric[],numeric[],uuid[])')::oid, 0), coalesce(to_regprocedure('public._crm_radar_items(text,integer[],uuid[])')::oid, 0), coalesce(to_regprocedure('public._crm_radar_active(uuid,public.listing_type,public.property_category,boolean)')::oid, 0), coalesce(to_regprocedure('public.crm_radar(uuid,jsonb)')::oid, 0), coalesce(to_regprocedure('public.crm_radar_trend(uuid,date,date,timestamp with time zone,jsonb)')::oid, 0))) then
    raise exception 'DUR: aynı adla farklı imzalı fonksiyon var';
  end if;
end
$koruma$;

-- -----------------------------------------------------------------------------
-- (1) Paket hakkı (OD-1: Profesyonel + Kurumsal)
-- -----------------------------------------------------------------------------
insert into public.feature_catalog (key, label, kind) values
  ('analytics.demand', 'Talep Radar: bölgesel talep analizi', 'plan')
on conflict (key) do nothing;

insert into public.plan_features (plan_id, feature_key)
select m.plan_id, m.feature_key
  from (values ('profesyonel', 'analytics.demand'), ('kurumsal', 'analytics.demand')) as m (plan_id, feature_key)
  join public.plans p on p.id = m.plan_id
on conflict (plan_id, feature_key) do nothing;

-- -----------------------------------------------------------------------------
-- (2) Yardımcılar
-- -----------------------------------------------------------------------------
-- Erişim kapısı. Hata kodları: forbidden (izin), feature_unavailable (paket), subscription_suspended (askı)
create or replace function public._crm_radar_gate(p_org uuid)
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_org is null or not public.has_org_permission(p_org, 'leads.read') or not public.has_org_permission(p_org, 'analytics.read') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.org_feature_set(p_org) f where f.feature_key = 'analytics.demand') then
    raise exception 'feature_unavailable' using errcode = 'P0001', hint = 'Talep Radar paketinizde bulunmuyor.';
  end if;
  -- Askıdaki ofis: kapalı. Kısıtlı (ek süre sonrası) ofis okuyabilir (OD-8).
  if coalesce((select e.phase from public.org_entitlement(p_org) e), 'suspended') = 'suspended' then
    raise exception 'subscription_suspended' using errcode = 'P0001', hint = 'Abonelik askıda: Talep Radar kapalı.';
  end if;
end;
$$;

-- k-anonim hücre: tekil müşteri 1–4 → bastırılır (kriter sayısı da); 0 gösterilir
create or replace function public._crm_radar_cell(p_customers bigint, p_criteria bigint)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when coalesce(p_customers, 0) between 1 and 4
              then jsonb_build_object('customers', null, 'criteria', null, 'suppressed', true)
              else jsonb_build_object('customers', coalesce(p_customers, 0), 'criteria', coalesce(p_criteria, 0), 'suppressed', false) end;
$$;

-- Sabit bantlar (yarı açık [alt, üst), son bant üstü açık): değer ve müşteri dizileri AYNI sırada (tek toplamadan)
create or replace function public._crm_radar_bands(p_bounds numeric[], p_vals numeric[], p_customers uuid[])
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_agg(jsonb_build_object('min', b.lo, 'max', b.hi) || public._crm_radar_cell(
           (select count(distinct v.c) from unnest(p_vals, p_customers) as v (x, c) where v.x >= b.lo and (b.hi is null or v.x < b.hi)),
           (select count(*) from unnest(p_vals, p_customers) as v (x, c) where v.x >= b.lo and (b.hi is null or v.x < b.hi)))
         order by b.i)
    from (select i, p_bounds[i] as lo, p_bounds[i + 1] as hi from generate_subscripts(p_bounds, 1) as i) b;
$$;

-- Kimlik kırılımı (tür, oda, özellik): (kimlik, müşteri) çiftleri → kimliğe göre sıralı hücre listesi
create or replace function public._crm_radar_items(p_key text, p_ids integer[], p_customers uuid[])
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(p_key, t.id) || public._crm_radar_cell(t.cu, t.cr) order by t.id), '[]'::jsonb)
    from (select v.id, count(distinct v.c) as cu, count(*) as cr from unnest(p_ids, p_customers) as v (id, c) group by v.id) t;
$$;

-- Süzgeç JSON'u: bilinmeyen anahtar ve geçersiz değer → invalid_filter. listing_type zorunlu (sale | rent).
-- Görünüm düzeyi: süzgeçsiz il; city_id → ilçe; district_id → mahalle (il ilçeden çözülür; verilen il ile tutarlı olmalı).
create or replace function public._crm_radar_filters(p_filters jsonb,
  out listing_type public.listing_type, out category public.property_category, out city_id integer, out district_id integer,
  out currency text, out mine boolean, out level text)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  f jsonb := coalesce(p_filters, '{}'::jsonb);
  k text;
  v_city integer;
begin
  if jsonb_typeof(f) <> 'object' then
    raise exception 'invalid_filter' using errcode = '22023', hint = 'Süzgeç bir nesne olmalı.';
  end if;
  for k in select jsonb_object_keys(f) loop
    if k not in ('listing_type', 'category', 'city_id', 'district_id', 'currency', 'scope') then
      raise exception 'invalid_filter' using errcode = '22023', hint = 'Bilinmeyen süzgeç: ' || k;
    end if;
  end loop;
  begin
    listing_type := (f ->> 'listing_type')::public.listing_type;
    category := (f ->> 'category')::public.property_category;
    city_id := (f ->> 'city_id')::integer;
    district_id := (f ->> 'district_id')::integer;
  exception when invalid_text_representation or numeric_value_out_of_range or cannot_coerce or invalid_parameter_value then
    raise exception 'invalid_filter' using errcode = '22023', hint = 'Geçersiz süzgeç değeri.';
  end;
  if listing_type is null then
    raise exception 'invalid_filter' using errcode = '22023', hint = 'Satılık ya da kiralık seçin.';
  end if;
  currency := coalesce(f ->> 'currency', 'TRY');
  if currency not in ('TRY', 'USD', 'EUR', 'GBP') then
    raise exception 'invalid_filter' using errcode = '22023', hint = 'Geçersiz para birimi.';
  end if;
  if coalesce(f ->> 'scope', 'office') not in ('office', 'mine') then
    raise exception 'invalid_filter' using errcode = '22023', hint = 'Kapsam office ya da mine olmalı.';
  end if;
  mine := coalesce(f ->> 'scope', 'office') = 'mine';
  if district_id is not null then
    select d.city_id into v_city from public.districts d where d.id = district_id;
    if v_city is null or (city_id is not null and city_id <> v_city) then
      raise exception 'invalid_filter' using errcode = '22023', hint = 'İlçe seçilen ile ait değil.';
    end if;
    city_id := v_city;
  elsif city_id is not null and not exists (select 1 from public.cities c where c.id = city_id) then
    raise exception 'invalid_filter' using errcode = '22023', hint = 'Geçersiz il.';
  end if;
  level := case when district_id is not null then 'neighborhood' when city_id is not null then 'district' else 'city' end;
end;
$$;

-- Etkin kriter kümesi (R-ETKIN = KARAYS Match cr kümesi) + ilan türü / kategori / kapsam. İç fonksiyon da istemciden
-- çağrılabilir (invoker zinciri authenticated çalıştırma hakkı ister): kapı her çağrıda uygulanır.
create or replace function public._crm_radar_active(p_org uuid, p_listing_type public.listing_type, p_category public.property_category, p_mine boolean)
returns table (
  criteria_id uuid,
  customer_id uuid,
  category public.property_category,
  property_type_ids integer[],
  location_any boolean,
  budget_min numeric,
  budget_max numeric,
  currency text,
  budget_any boolean,
  m2_min integer,
  m2_max integer,
  m2_any boolean,
  room_counts smallint[],
  required_feature_ids integer[],
  preferred_feature_ids integer[],
  source text
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform public._crm_radar_gate(p_org);
  return query
  with cr as (
    select c.*
      from public.search_criteria c
      join public.customers cu on cu.id = c.customer_id
     where c.organization_id = p_org
       and c.status = 'active'
       and (c.valid_until is null or c.valid_until >= public.crm_local_date(now()))
       and cu.deleted_at is null and cu.anonymized_at is null and cu.merged_into is null
       and c.listing_type = p_listing_type
       and (p_category is null or c.category is null or c.category = p_category)
       and (not coalesce(p_mine, false) or cu.assigned_to = (select auth.uid()))
  )
  select cr.id, cr.customer_id, cr.category, cr.property_type_ids, cr.location_any, cr.budget_min, cr.budget_max, cr.currency,
         cr.budget_any, cr.m2_min, cr.m2_max, cr.m2_any, cr.room_counts, cr.required_feature_ids, cr.preferred_feature_ids, cr.source
    from cr;
end;
$$;

-- -----------------------------------------------------------------------------
-- (3) Anlık görünüm
-- -----------------------------------------------------------------------------

commit;
select 'PARÇA 1/3 TAMAM' as durum;
