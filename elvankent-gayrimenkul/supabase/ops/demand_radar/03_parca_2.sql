-- P5-1 DR 03 · PARÇA 2/3 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin if not exists (select 1 from pg_proc where proname = '_crm_radar_active' and pronamespace = 'public'::regnamespace) then raise exception 'DUR: önce PARÇA 1 çalıştırılmalı'; end if; end $sira$;

create or replace function public.crm_radar(p_org uuid, p_filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  f record;
  v_today date := public.crm_local_date(now());
  -- OD-7 sabit bantlar (alt sınırlar), yalnız TRY
  v_budget numeric[];
  v_m2 numeric[] := array[0, 75, 100, 150, 200, 300];
  r jsonb;
begin
  perform public._crm_radar_gate(p_org);
  select * into f from public._crm_radar_filters(p_filters);
  v_budget := case when f.currency <> 'TRY' then null
                   when f.listing_type = 'sale' then array[0, 2000000, 4000000, 6000000, 10000000, 20000000]::numeric[]
                   else array[0, 15000, 25000, 40000, 60000]::numeric[] end;

  with base as materialized (
    select * from public._crm_radar_active(p_org, f.listing_type, f.category, f.mine)
  ),
  loc as materialized (
    select l.criteria_id, b.customer_id, l.city_id, l.district_id, l.neighborhood_id
      from public.search_criteria_locations l
      join base b on b.criteria_id = l.criteria_id
     where l.organization_id = p_org
  ),
  -- Seçili coğrafya kümesi (profil ve üst kartlar bu kümeden)
  s as materialized (
    select b.* from base b
     where f.city_id is null
        or exists (select 1 from loc where loc.criteria_id = b.criteria_id and loc.city_id = f.city_id
                     and (f.district_id is null or loc.district_id = f.district_id))
  ),
  on_hold as (
    select c.id, c.customer_id
      from public.search_criteria c
      join public.customers cu on cu.id = c.customer_id
     where c.organization_id = p_org
       and c.status = 'on_hold'
       and (c.valid_until is null or c.valid_until >= v_today)
       and cu.deleted_at is null and cu.anonymized_at is null and cu.merged_into is null
       and c.listing_type = f.listing_type
       and (f.category is null or c.category is null or c.category = f.category)
       and (not f.mine or cu.assigned_to = (select auth.uid()))
       and (f.city_id is null or exists (select 1 from public.search_criteria_locations l where l.criteria_id = c.id and l.city_id = f.city_id
                                           and (f.district_id is null or l.district_id = f.district_id)))
  ),
  -- Bölge talebi (M-03) ve üst bölge geneli (M-04a)
  dem as (
    select case f.level when 'city' then loc.city_id when 'district' then loc.district_id else loc.neighborhood_id end as rid,
           count(distinct loc.customer_id) as cu, count(distinct loc.criteria_id) as cr
      from loc
     where case f.level when 'city' then true
                        when 'district' then loc.city_id = f.city_id and loc.district_id is not null
                        else loc.district_id = f.district_id and loc.neighborhood_id is not null end
     group by 1
  ),
  up_dem as (
    select count(distinct loc.customer_id) as cu, count(distinct loc.criteria_id) as cr
      from loc
     where case f.level when 'district' then loc.city_id = f.city_id and loc.district_id is null
                        when 'neighborhood' then loc.district_id = f.district_id and loc.neighborhood_id is null
                        else false end
  ),
  -- Portföy arzı (M-12); rid boş = alt bölgesi belirtilmemiş ilan
  sup_g as (
    select case f.level when 'city' then p.city_id when 'district' then p.district_id else p.neighborhood_id end as rid, count(*) as n
      from public.properties p
     where p.organization_id = p_org and p.status = 'published' and p.deleted_at is null
       and p.listing_type = f.listing_type and (f.category is null or p.category = f.category)
       and (f.city_id is null or p.city_id = f.city_id) and (f.district_id is null or p.district_id = f.district_id)
     group by 1
  ),
  reg as (
    select coalesce(d.rid, s2.rid) as rid, coalesce(d.cu, 0) as cu, coalesce(d.cr, 0) as cr, coalesce(s2.n, 0) as supply
      from dem d full join (select * from sup_g where rid is not null) s2 on s2.rid = d.rid
  ),
  reg_named as (
    select reg.*, case f.level when 'city' then (select c.name from public.cities c where c.id = reg.rid)
                               when 'district' then (select d.name from public.districts d where d.id = reg.rid)
                               else (select n.name from public.neighborhoods n where n.id = reg.rid) end as name,
           reg.cu between 1 and 4 as hidden
      from reg
  ),
  -- Profil (M-05 … M-11): seçili coğrafya kümesi
  bud as (
    select s.customer_id, s.criteria_id, s.currency, s.budget_max,
           case when s.budget_any then 'any' when s.budget_max is null and s.budget_min is null then 'unspecified'
                when s.budget_max is not null then 'max' else 'min_only' end as kind
      from s
  ),
  oth as (select * from bud x where x.kind in ('max', 'min_only') and x.currency <> f.currency),
  m2k as (
    select s.customer_id, s.criteria_id, s.m2_max,
           case when s.m2_any then 'any' when s.m2_max is null and s.m2_min is null then 'unspecified'
                when s.m2_max is not null then 'max' else 'min_only' end as kind
      from s
  ),
  -- Oda yalnız konut kriterlerinde (konut dışı kategori seçiliyse yok)
  konut as (select * from s where s.category = 'konut' and (f.category is null or f.category = 'konut'))
  select jsonb_build_object(
    'meta', jsonb_build_object(
      'as_of', now(),
      'today', v_today,
      'data_since', (select min(c.created_at) from public.search_criteria c where c.organization_id = p_org),
      'scope', case when f.mine then 'mine' else 'office' end,
      'k', 5,
      'level', f.level,
      'filters', jsonb_build_object('listing_type', f.listing_type, 'category', f.category, 'city_id', f.city_id,
                                    'district_id', f.district_id, 'currency', f.currency)
    ),
    -- Üst kartlar (M-01, M-02, beklemede): her zaman gösterilir
    'totals', jsonb_build_object(
      'customers', (select count(distinct s.customer_id) from s),
      'criteria', (select count(*) from s),
      'on_hold_customers', (select count(distinct h.customer_id) from on_hold h),
      'on_hold_criteria', (select count(*) from on_hold h)
    ),
    'regions', coalesce((
      select jsonb_agg(jsonb_build_object('id', g.rid, 'name', g.name, 'supply', g.supply,
               'demand_supply', case when g.hidden or g.supply = 0 then null else round(g.cu::numeric / g.supply, 2) end,
               'no_supply', g.supply = 0) || public._crm_radar_cell(g.cu, g.cr)
             order by g.hidden, case when g.hidden then null else g.cu end desc nulls last, g.supply desc, g.name, g.rid)
        from reg_named g where g.rid is not null), '[]'::jsonb),
    'upper', case when f.level = 'city' then null else (
      select jsonb_build_object('level', case f.level when 'district' then 'city' else 'district' end,
               'id', case f.level when 'district' then f.city_id else f.district_id end,
               'name', case f.level when 'district' then (select c.name from public.cities c where c.id = f.city_id)
                                    else (select d.name from public.districts d where d.id = f.district_id) end,
               'supply_unspecified', (select count(*) from sup_g where sup_g.rid is null))
             || public._crm_radar_cell(u.cu, u.cr)
        from up_dem u) end,
    -- Konumsuz kovalar (M-04b fark etmez, M-04c belirtilmemiş): coğrafi süzgeçten bağımsız
    'buckets', jsonb_build_object(
      'location_any', (select public._crm_radar_cell(count(distinct b.customer_id), count(*)) from base b where b.location_any),
      'location_unknown', (select public._crm_radar_cell(count(distinct b.customer_id), count(*)) from base b
                            where not b.location_any and not exists (select 1 from loc where loc.criteria_id = b.criteria_id))
    ),
    'profile', jsonb_build_object(
      'budget', jsonb_build_object(
        'currency', f.currency,
        'bands', case when v_budget is not null then (select public._crm_radar_bands(v_budget, array_agg(x.budget_max), array_agg(x.customer_id))
                                                        from bud x where x.kind = 'max' and x.currency = f.currency) end,
        'min_only', (select public._crm_radar_cell(count(distinct x.customer_id), count(*)) from bud x where x.kind = 'min_only' and x.currency = f.currency),
        'any', (select public._crm_radar_cell(count(distinct x.customer_id), count(*)) from bud x where x.kind = 'any'),
        'unspecified', (select public._crm_radar_cell(count(distinct x.customer_id), count(*)) from bud x where x.kind = 'unspecified'),
        -- Diğer para birimleri: grup < 5 müşteri → tek "yetersiz veri" satırı
        'other_currencies', case
          when (select count(distinct o.customer_id) from oth o) = 0 then '[]'::jsonb
          when (select count(distinct o.customer_id) from oth o) < 5 then jsonb_build_array(jsonb_build_object('currency', null, 'insufficient', true))
          else (select jsonb_agg(jsonb_build_object('currency', o.currency, 'insufficient', false) || public._crm_radar_cell(o.cu, o.cr) order by o.currency)
                  from (select o.currency, count(distinct o.customer_id) as cu, count(*) as cr from oth o group by 1) o) end,
        'stats', public._crm_an_stat((select array_agg(x.budget_max::double precision) from bud x where x.kind = 'max' and x.currency = f.currency))
      ),
      'property_types', jsonb_build_object(
        'items', (select public._crm_radar_items('id', array_agg(u.id), array_agg(s.customer_id)) from s, unnest(s.property_type_ids) as u (id)),
        'any', (select public._crm_radar_cell(count(distinct s.customer_id), count(*)) from s where cardinality(s.property_type_ids) = 0),
        'unspecified', (select public._crm_radar_cell(count(distinct s.customer_id), count(*)) from s where s.property_type_ids is null)
      ),
      'rooms', case when f.category is not null and f.category <> 'konut' then null else jsonb_build_object(
        'items', (select public._crm_radar_items('rooms', array_agg(u.n::integer), array_agg(k.customer_id)) from konut k, unnest(k.room_counts) as u (n)),
        'any', (select public._crm_radar_cell(count(distinct k.customer_id), count(*)) from konut k where cardinality(k.room_counts) = 0),
        'unspecified', (select public._crm_radar_cell(count(distinct k.customer_id), count(*)) from konut k where k.room_counts is null)
      ) end,
      'features', jsonb_build_object(
        'required', (select public._crm_radar_items('id', array_agg(u.id), array_agg(s.customer_id)) from s, unnest(s.required_feature_ids) as u (id)),
        'preferred', (select public._crm_radar_items('id', array_agg(u.id), array_agg(s.customer_id)) from s, unnest(s.preferred_feature_ids) as u (id))
      ),
      'm2', jsonb_build_object(
        'bands', (select public._crm_radar_bands(v_m2, array_agg(x.m2_max::numeric), array_agg(x.customer_id)) from m2k x where x.kind = 'max'),
        'min_only', (select public._crm_radar_cell(count(distinct x.customer_id), count(*)) from m2k x where x.kind = 'min_only'),
        'any', (select public._crm_radar_cell(count(distinct x.customer_id), count(*)) from m2k x where x.kind = 'any'),
        'unspecified', (select public._crm_radar_cell(count(distinct x.customer_id), count(*)) from m2k x where x.kind = 'unspecified')
      ),
      'sources', (select jsonb_object_agg(src.k, (select public._crm_radar_cell(count(distinct s.customer_id), count(*)) from s where s.source = src.k))
                    from unnest(array['panel', 'web', 'lead']) as src (k))
    )
  ) into r;
  return r;
end;
$$;

commit;
select 'PARÇA 2/3 TAMAM' as durum;
