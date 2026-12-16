-- P5-1 DR 03 · PARÇA 3/3 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin if not exists (select 1 from pg_proc where proname = 'crm_radar' and pronamespace = 'public'::regnamespace) then raise exception 'DUR: önce PARÇA 2 çalıştırılmalı'; end if; end $sira$;

-- -----------------------------------------------------------------------------
-- (4) Eğilim (M-16 yeni talep, M-17 karşılanan / iptal)
-- -----------------------------------------------------------------------------
create or replace function public.crm_radar_trend(p_org uuid, p_from date, p_to date, p_as_of timestamptz, p_filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  w record;
  f record;
  v_uid uuid := (select auth.uid());
  v_unit text;
  v_step interval;
  r jsonb;
begin
  perform public._crm_radar_gate(p_org);
  -- Ortak pencere ve aralık denetimi (analytics.read + paket + en çok 366 gün, ters aralık, gelecek as_of → invalid_range)
  select * into w from public._crm_an_window(p_org, p_from, p_to, p_as_of, 'analytics.demand');
  select * into f from public._crm_radar_filters(p_filters);
  v_unit := case when p_to - p_from + 1 <= 90 then 'week' else 'month' end;
  v_step := case v_unit when 'week' then interval '1 week' else interval '1 month' end;

  with v1 as materialized (
    -- Kriterin 1. sürüm görüntüsü (konum, ilan türü, kategori); müşteri ve kapsam GÜNCEL kayıttan (RLS)
    select e.criteria_id, e.created_at, s.customer_id
      from public.search_criteria_events e
      join public.search_criteria s on s.id = e.criteria_id
      join public.customers cu on cu.id = s.customer_id
     where e.organization_id = p_org and e.action = 'created'
       and e.snapshot ->> 'listing_type' = f.listing_type::text
       and (f.category is null or e.snapshot ->> 'category' is null or e.snapshot ->> 'category' = f.category::text)
       and (not f.mine or cu.assigned_to = v_uid)
       and (f.city_id is null or exists (
             select 1 from jsonb_array_elements(case when jsonb_typeof(e.snapshot -> 'locations') = 'array' then e.snapshot -> 'locations' else '[]'::jsonb end) x
              where (x ->> 'city_id')::integer = f.city_id and (f.district_id is null or (x ->> 'district_id')::integer = f.district_id)))
  ),
  created as (
    select v.criteria_id, v.customer_id, date_trunc(v_unit, public.crm_local_date(v.created_at)::timestamp)::date as b
      from v1 v where v.created_at >= w.w_start and v.created_at < w.w_end
  ),
  last_status as (
    select distinct on (e.criteria_id) e.criteria_id, v.customer_id, e.snapshot ->> 'status' as status,
           date_trunc(v_unit, public.crm_local_date(e.created_at)::timestamp)::date as b
      from public.search_criteria_events e
      join v1 v on v.criteria_id = e.criteria_id
     where e.organization_id = p_org and e.action = 'status' and e.created_at >= w.w_start and e.created_at < w.w_end
     order by e.criteria_id, e.created_at desc, e.id desc
  ),
  closed as (select * from last_status where status in ('fulfilled', 'cancelled')),
  buckets as (
    select g::date as b
      from generate_series(date_trunc(v_unit, p_from::timestamp), date_trunc(v_unit, p_to::timestamp), v_step) g
  )
  select jsonb_build_object(
    'meta', jsonb_build_object(
      'as_of', p_as_of,
      'window', jsonb_build_object('from', p_from, 'to', p_to, 'start', w.w_start, 'end', w.w_end),
      'granularity', v_unit,
      'data_since', (select min(c.created_at) from public.search_criteria c where c.organization_id = p_org),
      'scope', case when f.mine then 'mine' else 'office' end,
      'k', 5,
      'filters', jsonb_build_object('listing_type', f.listing_type, 'category', f.category, 'city_id', f.city_id, 'district_id', f.district_id)
    ),
    -- Üst kartlar: dönem toplamları (her zaman gösterilir)
    'totals', jsonb_build_object(
      'new_customers', (select count(distinct c.customer_id) from created c),
      'new_criteria', (select count(*) from created c),
      'fulfilled_customers', (select count(distinct c.customer_id) from closed c where c.status = 'fulfilled'),
      'fulfilled_criteria', (select count(*) from closed c where c.status = 'fulfilled'),
      'cancelled_customers', (select count(distinct c.customer_id) from closed c where c.status = 'cancelled'),
      'cancelled_criteria', (select count(*) from closed c where c.status = 'cancelled')
    ),
    'series', (
      select jsonb_agg(jsonb_build_object(
               'start', greatest(k.b, p_from),
               'end', least((k.b + v_step)::date - 1, p_to),
               'new', (select public._crm_radar_cell(count(distinct c.customer_id), count(*)) from created c where c.b = k.b),
               'fulfilled', (select public._crm_radar_cell(count(distinct c.customer_id), count(*)) from closed c where c.b = k.b and c.status = 'fulfilled'),
               'cancelled', (select public._crm_radar_cell(count(distinct c.customer_id), count(*)) from closed c where c.b = k.b and c.status = 'cancelled'))
             order by k.b)
        from buckets k)
  ) into r;
  return r;
end;
$$;

revoke all on function public._crm_radar_gate(uuid) from public, anon;
revoke all on function public._crm_radar_cell(bigint, bigint) from public, anon;
revoke all on function public._crm_radar_bands(numeric[], numeric[], uuid[]) from public, anon;
revoke all on function public._crm_radar_items(text, integer[], uuid[]) from public, anon;
revoke all on function public._crm_radar_filters(jsonb) from public, anon;
revoke all on function public._crm_radar_active(uuid, public.listing_type, public.property_category, boolean) from public, anon;
revoke all on function public.crm_radar(uuid, jsonb) from public, anon;
revoke all on function public.crm_radar_trend(uuid, date, date, timestamptz, jsonb) from public, anon;
grant execute on function public._crm_radar_gate(uuid) to authenticated;
grant execute on function public._crm_radar_cell(bigint, bigint) to authenticated;
grant execute on function public._crm_radar_bands(numeric[], numeric[], uuid[]) to authenticated;
grant execute on function public._crm_radar_items(text, integer[], uuid[]) to authenticated;
grant execute on function public._crm_radar_filters(jsonb) to authenticated;
grant execute on function public._crm_radar_active(uuid, public.listing_type, public.property_category, boolean) to authenticated;
grant execute on function public.crm_radar(uuid, jsonb) to authenticated;
grant execute on function public.crm_radar_trend(uuid, date, date, timestamptz, jsonb) to authenticated;

notify pgrst, 'reload schema';


do $kontrol$
begin
  if not (to_regprocedure('public._crm_radar_gate(uuid)') is not null and to_regprocedure('public._crm_radar_cell(bigint,bigint)') is not null and to_regprocedure('public._crm_radar_filters(jsonb)') is not null and to_regprocedure('public._crm_radar_bands(numeric[],numeric[],uuid[])') is not null and to_regprocedure('public._crm_radar_items(text,integer[],uuid[])') is not null and to_regprocedure('public._crm_radar_active(uuid,public.listing_type,public.property_category,boolean)') is not null and to_regprocedure('public.crm_radar(uuid,jsonb)') is not null and to_regprocedure('public.crm_radar_trend(uuid,date,date,timestamp with time zone,jsonb)') is not null) or not ((select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_crm_radar_gate', '_crm_radar_cell', '_crm_radar_filters', '_crm_radar_bands', '_crm_radar_items', '_crm_radar_active', 'crm_radar', 'crm_radar_trend')) = 8
                and not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_crm_radar_gate', '_crm_radar_cell', '_crm_radar_filters', '_crm_radar_bands', '_crm_radar_items', '_crm_radar_active', 'crm_radar', 'crm_radar_trend')
                                  and (p.prosecdef or not coalesce(p.proconfig @> array['search_path=""'], false)
                                       or has_function_privilege('anon', p.oid, 'execute') or not has_function_privilege('authenticated', p.oid, 'execute')))) or not ((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_radar(uuid,jsonb)')) is not distinct from 'ecd3c5c087e6dab4de79d8f176297b3e' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_radar_trend(uuid,date,date,timestamp with time zone,jsonb)')) is not distinct from '6dda3c85a6f33a9d9df29247e05a348b' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public._crm_radar_active(uuid,public.listing_type,public.property_category,boolean)')) is not distinct from '5c499c29e7c81c3f125f9ca30ece2933') or not ((select count(*) from public.plan_features where feature_key = 'analytics.demand' and plan_id in ('profesyonel', 'kurumsal')) = 2
                and not exists (select 1 from public.plan_features where feature_key = 'analytics.demand' and plan_id not in ('profesyonel', 'kurumsal'))
                and exists (select 1 from public.feature_catalog where key = 'analytics.demand' and kind = 'plan')) then
    raise exception 'KONTROL: fonksiyonlar, güvenlik (invoker / yetki), gövde özetleri ya da paket satırları beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;
commit;

select (select count(*) from public.plan_features) as paket_satiri, (select count(*) from public.feature_catalog) as katalog_satiri,
       (select count(*) from public.search_criteria) as kriter_sayisi;
