-- P5-1 DR 03 · PARÇA 4/4 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin if not exists (select 1 from pg_proc where proname = 'crm_radar' and pronamespace = 'public'::regnamespace) then raise exception 'DUR: önce PARÇA 3 çalıştırılmalı'; end if; end $sira$;

-- -----------------------------------------------------------------------------
-- (5) Eğilim (M-16 yeni talep, M-17 karşılanan / iptal)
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
  v_from date;
  v_to date;
  v_start timestamptz;
  v_end timestamptz;
  v_cur date;
  m text;
  v jsonb;
  r jsonb;
begin
  perform public._crm_radar_gate(p_org);
  -- Ortak pencere ve aralık denetimi (analytics.read + paket + en çok 366 gün, ters aralık, gelecek as_of → invalid_range)
  select * into w from public._crm_an_window(p_org, p_from, p_to, p_as_of, 'analytics.demand');
  select * into f from public._crm_radar_filters(p_filters);
  v_unit := case when p_to - p_from + 1 <= 90 then 'week' else 'month' end;
  v_step := case v_unit when 'week' then interval '1 week' else interval '1 month' end;
  -- Fark alma koruması: kova sınırlarına genişlet, en az 28 gün; yalnız TAMAMLANMIŞ kovalar (as_of gününü içeren kova ve
  -- sonrası raporlanmaz)
  v_from := date_trunc(v_unit, p_from::timestamp)::date;
  v_to := (date_trunc(v_unit, p_to::timestamp) + v_step)::date - 1;
  if v_to - v_from + 1 < 28 then
    raise exception 'invalid_range' using errcode = '22023', hint = 'Eğilim penceresi en az 28 gün (dört hafta) olmalı.';
  end if;
  v_start := v_from::timestamp at time zone 'Europe/Istanbul';
  v_cur := date_trunc(v_unit, public.crm_local_date(p_as_of)::timestamp)::date;
  v_end := least((v_to + 1)::timestamp at time zone 'Europe/Istanbul', v_cur::timestamp at time zone 'Europe/Istanbul');
  if v_end <= v_start then
    raise exception 'invalid_range' using errcode = '22023', hint = 'Pencerede henüz tamamlanmış dönem yok.';
  end if;

  -- Pencere olayları (indeks: organization_id, action, created_at) + kriterin 1. sürüm görüntüsü (konum, ilan türü, kategori);
  -- müşteri ve kapsam GÜNCEL kayıttan (RLS); silinmiş ve arşivli müşteri hariç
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
       and (not f.mine or cu.assigned_to = v_uid)
       and (f.city_id is null or exists (
             select 1 from jsonb_array_elements(case when jsonb_typeof(v1.snapshot -> 'locations') = 'array' then v1.snapshot -> 'locations' else '[]'::jsonb end) x
              where (x ->> 'city_id')::integer = f.city_id and (f.district_id is null or (x ->> 'district_id')::integer = f.district_id)))
  ),
  created as (select * from ev where ev.action = 'created'),
  closed as (
    select * from (select distinct on (ev.criteria_id) ev.* from ev where ev.action = 'status' order by ev.criteria_id, ev.created_at desc, ev.id desc) x
     where x.status in ('fulfilled', 'cancelled')
  ),
  buckets as (
    select g::date as b
      from generate_series(v_from::timestamp, v_to::timestamp, v_step) g
     where g < v_cur
  )
  select jsonb_build_object(
    'meta', jsonb_build_object(
      'as_of', p_as_of,
      'as_of_day', public.crm_local_date(p_as_of),
      'complete_until', (v_end at time zone 'Europe/Istanbul')::date - 1,
      'window', jsonb_build_object('from', v_from, 'to', v_to, 'requested_from', p_from, 'requested_to', p_to, 'start', v_start, 'end', v_end),
      'granularity', v_unit,
      'data_since', (select min(c.created_at) from public.search_criteria c where c.organization_id = p_org),
      'scope', case when f.mine then 'mine' else 'office' end,
      'k', 5,
      'filters', jsonb_build_object('listing_type', f.listing_type, 'category', f.category, 'city_id', f.city_id, 'district_id', f.district_id)
    ),
    -- Dönem toplamları ve seri: yalnız tekil müşteri (kriter sayısı yok), k-anonim
    'totals', jsonb_build_object(
      'new', (select public._crm_radar_count(count(distinct c.customer_id)) from created c),
      'fulfilled', (select public._crm_radar_count(count(distinct c.customer_id)) from closed c where c.status = 'fulfilled'),
      'cancelled', (select public._crm_radar_count(count(distinct c.customer_id)) from closed c where c.status = 'cancelled')
    ),
    'series', coalesce((
      select jsonb_agg(jsonb_build_object(
               'start', k.b,
               'end', (k.b + v_step)::date - 1,
               'new', (select public._crm_radar_count(count(distinct c.customer_id)) from created c where c.b = k.b),
               'fulfilled', (select public._crm_radar_count(count(distinct c.customer_id)) from closed c where c.b = k.b and c.status = 'fulfilled'),
               'cancelled', (select public._crm_radar_count(count(distinct c.customer_id)) from closed c where c.b = k.b and c.status = 'cancelled'))
             order by k.b)
        from buckets k), '[]'::jsonb)
  ) into r;
  -- İkincil bastırma: her ölçünün zaman serisi bir bölüntüdür (toplamı üst kartta)
  foreach m in array array['new', 'fulfilled', 'cancelled'] loop
    v := public._crm_radar_secondary((select jsonb_agg(t.x -> m order by t.i) from jsonb_array_elements(r -> 'series') with ordinality as t (x, i)));
    r := jsonb_set(r, '{series}', (select jsonb_agg(t.x || jsonb_build_object(m, v -> (t.i::int - 1)) order by t.i)
                                     from jsonb_array_elements(r -> 'series') with ordinality as t (x, i)));
  end loop;
  return r;
end;
$$;
revoke all on function public.crm_radar_trend(uuid, date, date, timestamptz, jsonb) from public, anon;
grant execute on function public.crm_radar_trend(uuid, date, date, timestamptz, jsonb) to authenticated;

notify pgrst, 'reload schema';


do $kontrol$
begin
  if not (to_regprocedure('public._crm_radar_gate(uuid)') is not null and to_regprocedure('public._crm_radar_cell(bigint,bigint)') is not null and to_regprocedure('public._crm_radar_count(bigint)') is not null and to_regprocedure('public._crm_radar_filters(jsonb)') is not null and to_regprocedure('public._crm_radar_bands(numeric[],numeric[],uuid[])') is not null and to_regprocedure('public._crm_radar_items(text,integer[],uuid[])') is not null and to_regprocedure('public._crm_radar_stats(numeric[],uuid[])') is not null and to_regprocedure('public._crm_radar_secondary(jsonb)') is not null and to_regprocedure('public._crm_radar_partition(jsonb)') is not null and to_regprocedure('public._crm_radar_active(uuid,public.listing_type,public.property_category,boolean)') is not null and to_regprocedure('public.crm_radar(uuid,jsonb)') is not null and to_regprocedure('public.crm_radar_trend(uuid,date,date,timestamp with time zone,jsonb)') is not null) or not ((select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_crm_radar_gate', '_crm_radar_cell', '_crm_radar_count', '_crm_radar_filters', '_crm_radar_bands', '_crm_radar_items', '_crm_radar_stats', '_crm_radar_secondary', '_crm_radar_partition', '_crm_radar_active', 'crm_radar', 'crm_radar_trend')) = 12
                and not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_crm_radar_gate', '_crm_radar_cell', '_crm_radar_count', '_crm_radar_filters', '_crm_radar_bands', '_crm_radar_items', '_crm_radar_stats', '_crm_radar_secondary', '_crm_radar_partition', '_crm_radar_active', 'crm_radar', 'crm_radar_trend')
                                  and (p.prosecdef or not coalesce(p.proconfig @> array['search_path=""'], false)
                                       or has_function_privilege('anon', p.oid, 'execute') or not has_function_privilege('authenticated', p.oid, 'execute')))) or not ((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_radar(uuid,jsonb)')) is not distinct from 'a2452bb05dd32bdb1ed12fca018e530f' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_radar_trend(uuid,date,date,timestamp with time zone,jsonb)')) is not distinct from '500184ef5b2caadcc05fb44841a73d2d' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public._crm_radar_active(uuid,public.listing_type,public.property_category,boolean)')) is not distinct from '533c7ec031c6fe8ddf8645506251c76d') or not ((select count(*) from public.plan_features where feature_key = 'analytics.demand' and plan_id in ('profesyonel', 'kurumsal')) = 2
                and not exists (select 1 from public.plan_features where feature_key = 'analytics.demand' and plan_id not in ('profesyonel', 'kurumsal'))
                and exists (select 1 from public.feature_catalog where key = 'analytics.demand' and kind = 'plan')) or not coalesce(pg_get_indexdef(to_regclass('public.search_criteria_events_org_action_idx')) like '%ON public.search_criteria_events USING btree (organization_id, action, created_at)', false) then
    raise exception 'KONTROL: fonksiyonlar, güvenlik (invoker / yetki), gövde özetleri, paket satırları ya da indeks beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;
commit;

select (select count(*) from public.plan_features) as paket_satiri, (select count(*) from public.feature_catalog) as katalog_satiri,
       (select count(*) from public.search_criteria) as kriter_sayisi;
