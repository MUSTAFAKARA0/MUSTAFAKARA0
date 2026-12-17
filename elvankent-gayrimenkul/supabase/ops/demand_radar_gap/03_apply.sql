-- =============================================================================
-- Talep Radar boşluk — 3/5 UYGULAMA: supabase/pending/20270517000001_demand_radar_gap.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Yalnız bir okuma fonksiyonu eklenir; tablo, indeks, paket satırı ve veri DEĞİŞMEZ, tablo kilidi alınmaz.
-- Telefonda SQL Editor büyük dosyada donarsa aynı gövde 03_parca_1…N.sql dosyalarındadır.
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
            and to_regprocedure('public._crm_radar_count(bigint)') is not null and to_regprocedure('public._crm_radar_secondary(jsonb)') is not null
            and to_regprocedure('public.crm_radar(uuid,jsonb)') is not null) then
    raise exception 'DUR: ön koşul eksik — önce demand_radar (P5-1) runbook''u';
  end if;
  if not (to_regprocedure('public._crm_match_gate(uuid)') is not null and to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)') is not null
            and coalesce(pg_get_function_result(to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)')) like '%kind text%', false)
            and exists (select 1 from public.feature_catalog where key = 'match.core')) then
    raise exception 'DUR: ön koşul eksik — önce match_core (P3-1) ve match_events (P3-2)';
  end if;
  if not (to_regclass('public.properties') is not null and to_regclass('public.search_criteria_locations') is not null
            and to_regprocedure('public.crm_local_date(timestamp with time zone)') is not null
            and to_regclass('public.cities') is not null and to_regclass('public.districts') is not null and to_regclass('public.neighborhoods') is not null) then
    raise exception 'DUR: çalışma anı bağımlılığı eksik';
  end if;
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'crm_radar_gap'
                   and p.oid <> coalesce(to_regprocedure('public.crm_radar_gap(uuid,jsonb)')::oid, 0)) then
    raise exception 'DUR: aynı adla farklı imzalı fonksiyon var';
  end if;
end
$koruma$;

-- ---- 20270517000001_demand_radar_gap ------------------------------------------------
-- -----------------------------------------------------------------------------
-- (1) Boşluk görünümü
-- -----------------------------------------------------------------------------
-- base: etkin küme (DR) · loc: konumları · s: seçili coğrafya · pr: seçili ilan türü / kategorideki yayındaki ilanlar ·
-- ex: tam çiftler (Match, yalnız exact) · met / reg: üst kart ve bölge bölüntüleri · top: M-15
create or replace function public.crm_radar_gap(p_org uuid, p_filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  f record;
  -- Ölçek sınırları: başlıktaki "Ölçek" (own / own_pool çağıranda daha düşük)
  v_full_cap bigint := 1500000;
  v_pre_cap constant bigint := 1000000;
  v_pre_weight numeric := 1.0;
  v_top constant integer := 50;
  v_full bigint;
  v_pub bigint;
  v_pre bigint;
  v_lateral boolean := false;
  r jsonb;
begin
  perform public._crm_radar_gate(p_org);
  perform public._crm_match_gate(p_org);
  select * into f from public._crm_radar_filters(p_filters);
  if not (p_org in (select public.crm_all_org_ids())) then
    v_full_cap := 800000;
    v_pre_weight := 1.2;
  end if;

  -- Tam yol maliyeti: aday çift = görünür etkin kriter × aynı türdeki yayındaki ilan
  select coalesce(sum(c.n * p.n), 0), coalesce(sum(p.n), 0) into v_full, v_pub
    from (select p.listing_type, count(*) as n from public.properties p
           where p.organization_id = p_org and p.status = 'published' and p.deleted_at is null group by 1) p
    left join (select c.listing_type, count(*) as n from public.search_criteria c
                where c.organization_id = p_org and c.status = 'active' group by 1) c on c.listing_type = p.listing_type;
  if v_full > v_full_cap then
    -- Ön süzgeç (plan §6.3): seçili coğrafyadaki ilanlara uyabilecek kriterler (cand ile aynı koşul)
    select count(*) into v_pre
      from public._crm_radar_active(p_org, f.listing_type, f.category, f.mine) b
     where f.city_id is null or b.location_any
        or not exists (select 1 from public.search_criteria_locations l where l.criteria_id = b.criteria_id)
        or exists (select 1 from public.search_criteria_locations l where l.criteria_id = b.criteria_id and l.city_id = f.city_id
                     and (f.district_id is null or l.district_id is null or l.district_id = f.district_id));
    if v_pre * (v_pub + 6000) * v_pre_weight > v_pre_cap then
      raise exception 'too_broad' using errcode = 'P0001', hint = 'Seçim çok geniş: bir ilçe seçin ya da "Kendi müşterilerim" kapsamına geçin.';
    end if;
    v_lateral := true;
  end if;

  with base as materialized (
    select * from public._crm_radar_active(p_org, f.listing_type, f.category, f.mine)
  ),
  loc as materialized (
    select l.criteria_id, b.customer_id, l.city_id, l.district_id, l.neighborhood_id
      from public.search_criteria_locations l
      join base b on b.criteria_id = l.criteria_id
     where l.organization_id = p_org
  ),
  s as materialized (
    select b.criteria_id, b.customer_id from base b
     where f.city_id is null
        or exists (select 1 from loc where loc.criteria_id = b.criteria_id and loc.city_id = f.city_id
                     and (f.district_id is null or loc.district_id = f.district_id))
  ),
  pr as materialized (
    select p.id, p.title, p.reference_no, p.city_id, p.district_id, p.neighborhood_id, p.published_at,
           case f.level when 'city' then p.city_id when 'district' then p.district_id else p.neighborhood_id end as rid,
           (f.city_id is null or p.city_id = f.city_id) and (f.district_id is null or p.district_id = f.district_id) as in_geo
      from public.properties p
     where p.organization_id = p_org and p.status = 'published' and p.deleted_at is null
       and p.listing_type = f.listing_type and (f.category is null or p.category = f.category)
  ),
  cand as (
    select b.criteria_id from base b
     where f.city_id is null or b.location_any
        or not exists (select 1 from loc where loc.criteria_id = b.criteria_id)
        or exists (select 1 from loc where loc.criteria_id = b.criteria_id and loc.city_id = f.city_id
                     and (f.district_id is null or loc.district_id is null or loc.district_id = f.district_id))
  ),
  -- KARAYS Match tek kuralı; YALNIZ exact. İki yoldan yalnız biri çalışır (sonuç aynı)
  mp as (
    select m.criteria_id, m.customer_id, m.property_id, m.kind
      from public._crm_match_pairs(p_org, null, null) m
     where not v_lateral
    union all
    select m.criteria_id, m.customer_id, m.property_id, m.kind
      from cand cross join lateral public._crm_match_pairs(p_org, cand.criteria_id, null) m
     where v_lateral
  ),
  ex as materialized (
    select distinct mp.criteria_id, mp.customer_id, mp.property_id, pr.rid, pr.in_geo
      from mp
      join base b on b.criteria_id = mp.criteria_id
      join pr on pr.id = mp.property_id
     where mp.kind = 'exact'
  ),
  met_c as (select distinct ex.criteria_id from ex),
  tot as (
    select count(distinct s.customer_id) as active, count(distinct s.customer_id) filter (where mc.criteria_id is not null) as met
      from s left join met_c mc on mc.criteria_id = s.criteria_id
  ),
  -- Bölge talebi (M-03) ve bölgede karşılanan (aynı bölgedeki ilanla tam çift)
  lv as (
    select distinct loc.criteria_id, loc.customer_id,
           case f.level when 'city' then loc.city_id when 'district' then loc.district_id else loc.neighborhood_id end as rid
      from loc
     where case f.level when 'city' then true
                        when 'district' then loc.city_id = f.city_id and loc.district_id is not null
                        else loc.district_id = f.district_id and loc.neighborhood_id is not null end
  ),
  dem as (select lv.rid, count(distinct lv.customer_id) as cu from lv group by lv.rid),
  dmet as (
    select lv.rid, count(distinct lv.customer_id) as met
      from lv join ex on ex.criteria_id = lv.criteria_id and ex.rid = lv.rid
     group by lv.rid
  ),
  sup as (select pr.rid, count(*) as n from pr where pr.in_geo group by pr.rid),
  reg as (
    select d.rid, d.cu, d.cu - coalesce(m.met, 0) as unmet, coalesce(sp.n, 0) as supply,
           public._crm_radar_secondary(jsonb_build_array(public._crm_radar_count(d.cu - coalesce(m.met, 0)), public._crm_radar_count(coalesce(m.met, 0)))) -> 0 as unmet_cell,
           case f.level when 'city' then (select c.name from public.cities c where c.id = d.rid)
                        when 'district' then (select x.name from public.districts x where x.id = d.rid)
                        else (select n.name from public.neighborhoods n where n.id = d.rid) end as name
      from dem d
      left join dmet m on m.rid = d.rid
      left join sup sp on sp.rid = d.rid
     where d.rid is not null and d.cu > 0
  ),
  -- M-15: seçili coğrafyadaki ilanlar
  lst as (
    select ex.property_id, count(distinct ex.customer_id) as cu from ex where ex.in_geo group by ex.property_id
  ),
  top as (
    select pr.*, l.cu, l.cu between 1 and 4 as hidden
      from lst l join pr on pr.id = l.property_id
     order by l.cu between 1 and 4, case when l.cu between 1 and 4 then null else l.cu end desc nulls last, pr.published_at desc nulls last, pr.id
     limit v_top
  )
  select jsonb_build_object(
    'meta', jsonb_build_object(
      'as_of', now(),
      'today', public.crm_local_date(now()),
      'scope', case when f.mine then 'mine' else 'office' end,
      'k', 5,
      'level', f.level,
      'match', 'exact',
      'path', case when v_lateral then 'prefilter' else 'full' end,
      'listing_limit', v_top,
      'filters', jsonb_build_object('listing_type', f.listing_type, 'category', f.category, 'city_id', f.city_id, 'district_id', f.district_id)
    ),
    'totals', (select jsonb_build_object(
                 'active', public._crm_radar_count(t.active),
                 'unmet', public._crm_radar_secondary(jsonb_build_array(public._crm_radar_count(t.active - t.met), public._crm_radar_count(t.met))) -> 0)
                 from tot t),
    'regions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', g.rid,
               'name', g.name,
               'demand', public._crm_radar_count(g.cu),
               'unmet', g.unmet_cell,
               'supply', g.supply,
               'no_supply', g.supply = 0,
               'reason', case when g.unmet = 0 then null when g.supply = 0 then 'no_supply' else 'no_match' end)
             order by (g.unmet_cell ->> 'suppressed')::boolean,
                      case when (g.unmet_cell ->> 'suppressed')::boolean then null else g.unmet end desc nulls last, g.name, g.rid)
        from reg g), '[]'::jsonb),
    'listings', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id,
               'title', t.title,
               'reference_no', t.reference_no,
               'city', (select c.name from public.cities c where c.id = t.city_id),
               'district', (select x.name from public.districts x where x.id = t.district_id),
               'neighborhood', (select n.name from public.neighborhoods n where n.id = t.neighborhood_id),
               'published_at', t.published_at,
               'customers', public._crm_radar_count(t.cu))
             order by t.hidden, case when t.hidden then null else t.cu end desc nulls last, t.published_at desc nulls last, t.id)
        from top t), '[]'::jsonb)
  ) into r;
  return r;
end;
$$;
revoke all on function public.crm_radar_gap(uuid, jsonb) from public, anon;
grant execute on function public.crm_radar_gap(uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not (to_regprocedure('public.crm_radar_gap(uuid,jsonb)') is not null) or not ((select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'crm_radar_gap') = 1
                and not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'crm_radar_gap'
                                  and (p.prosecdef or p.provolatile <> 's' or not coalesce(p.proconfig @> array['search_path=""'], false)
                                       or has_function_privilege('anon', p.oid, 'execute') or not has_function_privilege('authenticated', p.oid, 'execute')))) or not ((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_radar_gap(uuid,jsonb)')) is not distinct from 'e9e26bb9bee6c4401a18b944c42588af') then
    raise exception 'KONTROL: fonksiyon, güvenlik (invoker / stable / yetki) ya da gövde özeti beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

select (to_regprocedure('public.crm_radar_gap(uuid,jsonb)') is not null) as crm_radar_gap_var, (select count(*) from public.plan_features) as paket_satiri;
