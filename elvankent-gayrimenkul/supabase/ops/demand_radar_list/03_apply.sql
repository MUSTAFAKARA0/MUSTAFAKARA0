-- =============================================================================
-- Talep Radar listesi — 3/5 UYGULAMA: supabase/pending/20270626000001_demand_radar_list.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · yazılı onay.
-- Yalnız bir okuma fonksiyonu eklenir; tablo, indeks, paket satırı ve veri DEĞİŞMEZ, tablo kilidi alınmaz.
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
  if not (to_regprocedure('public._crm_radar_gate(uuid)') is not null and to_regprocedure('public._crm_radar_filters(jsonb)') is not null
            and to_regprocedure('public._crm_radar_active(uuid,public.listing_type,public.property_category,boolean)') is not null
            and to_regprocedure('public.crm_radar(uuid,jsonb)') is not null
            and to_regprocedure('public.crm_radar_trend(uuid,date,date,timestamp with time zone,jsonb)') is not null) then
    raise exception 'DUR: ön koşul eksik — önce demand_radar runbook''u';
  end if;
  if not (to_regprocedure('public._crm_match_gate(uuid)') is not null and to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)') is not null
            and coalesce(pg_get_function_result(to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)')) like '%kind text%', false)) then
    raise exception 'DUR: ön koşul eksik — önce match_core ve match_events runbook''ları';
  end if;
  if not (to_regclass('public.search_criteria_locations') is not null and to_regclass('public.search_criteria_events') is not null
            and to_regprocedure('public.crm_local_date(timestamp with time zone)') is not null and to_regprocedure('public.crm_all_org_ids()') is not null
            and to_regprocedure('public._crm_an_window(uuid,date,date,timestamp with time zone,text)') is not null) then
    raise exception 'DUR: çalışma anı bağımlılığı eksik';
  end if;
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'crm_radar_customers'
                   and p.oid <> coalesce(to_regprocedure('public.crm_radar_customers(uuid,jsonb,text,date,date,integer,integer)')::oid, 0)) then
    raise exception 'DUR: crm_radar_customers adıyla farklı imzalı fonksiyon var';
  end if;
end
$koruma$;

-- ---- 20270626000001_demand_radar_list ------------------------------------------------
create or replace function public.crm_radar_customers(p_org uuid, p_filters jsonb, p_cell text default null,
  p_from date default null, p_to date default null, p_limit integer default 25, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
set plan_cache_mode = 'force_custom_plan'
as $$
declare
  f record;
  v_kind text;
  v_val text;
  v_num integer;
  v_bounds numeric[];
  v_hi numeric;
  v_day date;
  v_ids uuid[];
  -- karşılanmamış: crm_radar_gap ile aynı sınırlar
  v_full_cap bigint := 1500000;
  v_pre_weight numeric := 1.0;
  v_full bigint;
  v_pub bigint;
  v_pre bigint;
  v_lateral boolean := false;
  -- eğilim: crm_radar_trend ile aynı pencere
  v_unit text;
  v_step interval;
  v_first date;
  v_last date;
  v_cur date;
  v_start timestamptz;
  v_end timestamptz;
begin
  perform public._crm_radar_gate(p_org);
  if p_cell is null then
    return null;
  end if;
  select * into f from public._crm_radar_filters(p_filters);
  v_kind := split_part(p_cell, ':', 1);
  v_val := nullif(substr(p_cell, length(v_kind) + 2), '');
  if p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset < 0 then
    raise exception 'invalid_filter' using errcode = '22023', hint = 'Geçersiz sayfa.';
  end if;
  if v_val ~ '^\d{1,9}$' then
    v_num := v_val::integer;
  end if;

  -- Hücre adı ve değeri birlikte geçerli olmalı
  if not coalesce(case
       when v_kind in ('etkin', 'beklemede', 'ust', 'konum_farketmez', 'konumsuz', 'karsilanmamis') then v_val is null and p_cell = v_kind
       when v_kind in ('bolge', 'bolge_karsilanmamis', 'zorunlu', 'tercih') then v_num is not null
       when v_kind in ('tur', 'oda') then v_num is not null or v_val in ('farketmez', 'yok')
       when v_kind = 'm2' then v_num is not null or v_val in ('en_az', 'farketmez', 'yok')
       when v_kind = 'butce' then v_num is not null or v_val in ('en_az', 'farketmez', 'yok') or (v_val in ('TRY', 'USD', 'EUR', 'GBP') and v_val <> f.currency)
       when v_kind = 'kaynak' then v_val in ('panel', 'web', 'lead')
       when v_kind in ('yeni', 'karsilanan', 'iptal') then v_val is null or v_val ~ '^\d{4}-\d{2}-\d{2}$'
       else false end, false) then
    raise exception 'invalid_filter' using errcode = '22023', hint = 'Geçersiz hücre.';
  end if;

  if v_kind in ('butce', 'm2') and v_num is not null then
    v_bounds := case when v_kind = 'm2' then array[0, 75, 100, 150, 200, 300]
                     when f.currency <> 'TRY' then array[0]
                     when f.listing_type = 'sale' then array[0, 2000000, 4000000, 6000000, 10000000, 20000000]
                     else array[0, 15000, 25000, 40000, 60000] end;
    if array_position(v_bounds, v_num::numeric) is null then
      raise exception 'invalid_filter' using errcode = '22023', hint = 'Geçersiz bant.';
    end if;
    v_hi := v_bounds[array_position(v_bounds, v_num::numeric) + 1];
  end if;

  if v_kind = 'beklemede' then
    select array_agg(distinct c.customer_id) into v_ids
      from public.search_criteria c
      join public.customers cu on cu.id = c.customer_id
     where c.organization_id = p_org
       and c.status = 'on_hold'
       and (c.valid_until is null or c.valid_until >= public.crm_local_date(now()))
       and cu.deleted_at is null and cu.anonymized_at is null and cu.merged_into is null and cu.archived_at is null
       and c.listing_type = f.listing_type
       and (f.category is null or c.category is null or c.category = f.category)
       and (not f.mine or cu.assigned_to = (select auth.uid()))
       and (f.city_id is null or exists (select 1 from public.search_criteria_locations l where l.criteria_id = c.id and l.city_id = f.city_id
                                           and (f.district_id is null or l.district_id = f.district_id)));

  elsif v_kind in ('yeni', 'karsilanan', 'iptal') then
    perform public._crm_an_window(p_org, p_from, p_to, now(), 'analytics.demand');
    v_unit := case when p_to - p_from + 1 <= 90 then 'week' else 'month' end;
    v_step := case v_unit when 'week' then interval '1 week' else interval '1 month' end;
    v_first := date_trunc(v_unit, p_from::timestamp)::date;
    v_last := (date_trunc(v_unit, p_to::timestamp) + v_step)::date - 1;
    v_cur := date_trunc(v_unit, public.crm_local_date(now())::timestamp)::date;
    v_start := v_first::timestamp at time zone 'Europe/Istanbul';
    v_end := least((v_last + 1)::timestamp at time zone 'Europe/Istanbul', v_cur::timestamp at time zone 'Europe/Istanbul');
    if v_last - v_first + 1 < 28 or v_end <= v_start then
      raise exception 'invalid_range' using errcode = '22023', hint = 'Eğilim penceresi en az 28 gün olmalı ve tamamlanmış dönem içermeli.';
    end if;
    if v_val is not null then
      begin
        v_day := v_val::date;
      exception when datetime_field_overflow or invalid_datetime_format then
        raise exception 'invalid_filter' using errcode = '22023', hint = 'Geçersiz dönem.';
      end;
      if v_day <> date_trunc(v_unit, v_day::timestamp)::date or v_day < v_first or v_day > v_last then
        raise exception 'invalid_filter' using errcode = '22023', hint = 'Geçersiz dönem.';
      end if;
    end if;
    with ev as materialized (
      select e.id, e.criteria_id, e.action, e.created_at, e.snapshot ->> 'status' as status, s.customer_id,
             date_trunc(v_unit, public.crm_local_date(e.created_at)::timestamp)::date as b
        from public.search_criteria_events e
        join public.search_criteria_events v1 on v1.criteria_id = e.criteria_id and v1.version = 1 and v1.action = 'created'
        join public.search_criteria s on s.id = e.criteria_id
        join public.customers cu on cu.id = s.customer_id
       where e.organization_id = p_org and e.action in ('created', 'status') and e.created_at >= v_start and e.created_at < v_end
         and cu.deleted_at is null and cu.archived_at is null
         and v1.snapshot ->> 'listing_type' = f.listing_type::text
         and (f.category is null or v1.snapshot ->> 'category' is null or v1.snapshot ->> 'category' = f.category::text)
         and (not f.mine or cu.assigned_to = (select auth.uid()))
         and (f.city_id is null or exists (
               select 1 from jsonb_array_elements(case when jsonb_typeof(v1.snapshot -> 'locations') = 'array' then v1.snapshot -> 'locations' else '[]'::jsonb end) x
                where (x ->> 'city_id')::integer = f.city_id and (f.district_id is null or (x ->> 'district_id')::integer = f.district_id)))
    ),
    hit as (
      select ev.customer_id, ev.b from ev where v_kind = 'yeni' and ev.action = 'created'
      union all
      select x.customer_id, x.b
        from (select distinct on (ev.criteria_id) ev.* from ev where ev.action = 'status' order by ev.criteria_id, ev.created_at desc, ev.id desc) x
       where (v_kind = 'karsilanan' and x.status = 'fulfilled') or (v_kind = 'iptal' and x.status = 'cancelled')
    )
    select array_agg(distinct hit.customer_id) into v_ids from hit where v_day is null or hit.b = v_day;

  elsif v_kind in ('karsilanmamis', 'bolge_karsilanmamis') then
    perform public._crm_match_gate(p_org);
    if not (p_org in (select public.crm_all_org_ids())) then
      v_full_cap := 800000;
      v_pre_weight := 1.2;
    end if;
    select coalesce(sum(c.n * p.n), 0), coalesce(sum(p.n), 0) into v_full, v_pub
      from (select p.listing_type, count(*) as n from public.properties p
             where p.organization_id = p_org and p.status = 'published' and p.deleted_at is null group by 1) p
      left join (select c.listing_type, count(*) as n from public.search_criteria c
                  where c.organization_id = p_org and c.status = 'active' group by 1) c on c.listing_type = p.listing_type;
    if v_full > v_full_cap then
      select count(*) into v_pre
        from public._crm_radar_active(p_org, f.listing_type, f.category, f.mine) b
       where f.city_id is null or b.location_any
          or not exists (select 1 from public.search_criteria_locations l where l.criteria_id = b.criteria_id)
          or exists (select 1 from public.search_criteria_locations l where l.criteria_id = b.criteria_id and l.city_id = f.city_id
                       and (f.district_id is null or l.district_id is null or l.district_id = f.district_id));
      if v_pre * (v_pub + 6000) * v_pre_weight > 1000000 then
        raise exception 'too_broad' using errcode = 'P0001', hint = 'Seçim çok geniş: bir ilçe seçin ya da "Kendi müşterilerim" kapsamına geçin.';
      end if;
      v_lateral := true;
    end if;
    with base as materialized (
      select * from public._crm_radar_active(p_org, f.listing_type, f.category, f.mine)
    ),
    loc as materialized (
      select l.criteria_id, l.city_id, l.district_id,
             case f.level when 'city' then l.city_id when 'district' then l.district_id else l.neighborhood_id end as rid
        from public.search_criteria_locations l
        join base b on b.criteria_id = l.criteria_id
       where l.organization_id = p_org
    ),
    -- Hücrenin kriterleri: üst kartta seçili coğrafya, bölge satırında o bölge
    cell as materialized (
      select b.criteria_id, b.customer_id from base b
       where case when v_kind = 'karsilanmamis'
                  then f.city_id is null or exists (select 1 from loc where loc.criteria_id = b.criteria_id and loc.city_id = f.city_id
                                                       and (f.district_id is null or loc.district_id = f.district_id))
                  else exists (select 1 from loc where loc.criteria_id = b.criteria_id and loc.rid = v_num
                                  and (f.city_id is null or loc.city_id = f.city_id) and (f.district_id is null or loc.district_id = f.district_id)) end
    ),
    pr as materialized (
      select p.id
        from public.properties p
       where p.organization_id = p_org and p.status = 'published' and p.deleted_at is null
         and p.listing_type = f.listing_type and (f.category is null or p.category = f.category)
         and (v_kind = 'karsilanmamis'
              or case f.level when 'city' then p.city_id when 'district' then p.district_id else p.neighborhood_id end = v_num)
    ),
    mp as (
      select m.criteria_id, m.property_id, m.kind from public._crm_match_pairs(p_org, null, null) m where not v_lateral
      union all
      select m.criteria_id, m.property_id, m.kind
        from cell cross join lateral public._crm_match_pairs(p_org, cell.criteria_id, null) m
       where v_lateral
    ),
    met as (
      select distinct cell.customer_id
        from mp join cell on cell.criteria_id = mp.criteria_id join pr on pr.id = mp.property_id
       where mp.kind = 'exact'
    )
    select array_agg(distinct cell.customer_id) into v_ids from cell where cell.customer_id not in (select met.customer_id from met);

  else
    with base as materialized (
      select * from public._crm_radar_active(p_org, f.listing_type, f.category, f.mine)
    ),
    loc as materialized (
      select l.criteria_id, b.customer_id, l.city_id, l.district_id, l.neighborhood_id
        from public.search_criteria_locations l
        join base b on b.criteria_id = l.criteria_id
       where l.organization_id = p_org
    ),
    hit as (
      -- Bölge ve üst bölge geneli
      select loc.customer_id from loc
       where v_kind = 'bolge' and v_num = case f.level when 'city' then loc.city_id when 'district' then loc.district_id else loc.neighborhood_id end
         and (f.city_id is null or loc.city_id = f.city_id) and (f.district_id is null or loc.district_id = f.district_id)
      union all
      select loc.customer_id from loc
       where v_kind = 'ust' and case f.level when 'district' then loc.city_id = f.city_id and loc.district_id is null
                                             when 'neighborhood' then loc.district_id = f.district_id and loc.neighborhood_id is null
                                             else false end
      union all
      -- Konumsuz kovalar coğrafi süzgeçten bağımsızdır
      select b.customer_id from base b
       where (v_kind = 'konum_farketmez' and b.location_any)
          or (v_kind = 'konumsuz' and not b.location_any and not exists (select 1 from loc where loc.criteria_id = b.criteria_id))
      union all
      -- Üst kart ve profil: seçili coğrafyadaki kriterler
      select s.customer_id
        from base s
        cross join lateral (select
               case when s.budget_any then 'farketmez' when s.budget_max is null and s.budget_min is null then 'yok'
                    when s.budget_max is not null then 'en_cok' else 'en_az' end as budget_kind,
               case when s.m2_any then 'farketmez' when s.m2_max is null and s.m2_min is null then 'yok'
                    when s.m2_max is not null then 'en_cok' else 'en_az' end as m2_kind) k
       where (f.city_id is null or exists (select 1 from loc where loc.criteria_id = s.criteria_id and loc.city_id = f.city_id
                                             and (f.district_id is null or loc.district_id = f.district_id)))
         and case v_kind
               when 'etkin' then true
               when 'butce' then case
                 when v_num is not null then k.budget_kind = 'en_cok' and s.currency = f.currency and s.budget_max >= v_num and (v_hi is null or s.budget_max < v_hi)
                 when v_val in ('farketmez', 'yok') then k.budget_kind = v_val
                 when v_val = 'en_az' then k.budget_kind = 'en_az' and s.currency = f.currency
                 else k.budget_kind in ('en_cok', 'en_az') and s.currency = v_val end
               when 'm2' then case
                 when v_num is not null then k.m2_kind = 'en_cok' and s.m2_max >= v_num and (v_hi is null or s.m2_max < v_hi)
                 else k.m2_kind = v_val end
               when 'tur' then case v_val when 'yok' then s.property_type_ids is null when 'farketmez' then cardinality(s.property_type_ids) = 0
                                          else v_num = any (s.property_type_ids) end
               when 'oda' then s.category = 'konut' and (f.category is null or f.category = 'konut')
                               and case v_val when 'yok' then s.room_counts is null when 'farketmez' then cardinality(s.room_counts) = 0
                                              else v_num = any (s.room_counts) end
               when 'zorunlu' then v_num = any (s.required_feature_ids)
               when 'tercih' then v_num = any (s.preferred_feature_ids)
               when 'kaynak' then s.source = v_val
               else false end
    )
    select array_agg(distinct hit.customer_id) into v_ids from hit;
  end if;

  return jsonb_build_object(
    'total', coalesce(cardinality(v_ids), 0),
    'ids', coalesce((
      select jsonb_agg(t.id order by t.created_at desc, t.id)
        from (select cu.id, cu.created_at from public.customers cu
               where cu.organization_id = p_org and cu.id = any (v_ids)
               order by cu.created_at desc, cu.id limit p_limit offset p_offset) t), '[]'::jsonb));
end;
$$;
revoke all on function public.crm_radar_customers(uuid, jsonb, text, date, date, integer, integer) from public, anon;
grant execute on function public.crm_radar_customers(uuid, jsonb, text, date, date, integer, integer) to authenticated;

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not ((select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'crm_radar_customers') = 1
                and not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'crm_radar_customers'
                                  and (p.prosecdef or p.provolatile <> 's' or not coalesce(p.proconfig @> array['search_path=""'], false)
                                       or has_function_privilege('anon', p.oid, 'execute') or not has_function_privilege('authenticated', p.oid, 'execute')))) or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_radar_customers(uuid,jsonb,text,date,date,integer,integer)')) is distinct from 'b2b95c894869ed1d840bb51358f59657' then
    raise exception 'KONTROL: fonksiyon, güvenlik (invoker / stable / yetki) ya da gövde özeti beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

select (to_regprocedure('public.crm_radar_customers(uuid,jsonb,text,date,date,integer,integer)') is not null) as crm_radar_customers_var, (select count(*) from public.plan_features) as paket_satiri;
