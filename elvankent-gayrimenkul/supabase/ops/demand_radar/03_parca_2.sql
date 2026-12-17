-- P5-1 DR 03 · PARÇA 2/4 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin if not exists (select 1 from pg_proc where proname = '_crm_radar_stats' and pronamespace = 'public'::regnamespace) then raise exception 'DUR: önce PARÇA 1 çalıştırılmalı'; end if; end $sira$;

create or replace function public._crm_radar_secondary(p_cells jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  with c as (
    select t.x, t.i, coalesce((t.x ->> 'suppressed')::boolean, false) or coalesce((t.x ->> 'insufficient')::boolean, false) as hid,
           (t.x ->> 'customers')::bigint as cu
      from jsonb_array_elements(coalesce(p_cells, '[]'::jsonb)) with ordinality as t (x, i)
  ),
  tgt as (
    select c.i from c where not c.hid and c.cu > 0 and (select count(*) from c where c.hid) = 1 order by c.cu, c.i limit 1
  )
  select coalesce(jsonb_agg(case when c.i in (select tgt.i from tgt)
                                 then c.x || jsonb_build_object('customers', null, 'suppressed', true)
                                          || case when c.x ? 'criteria' then '{"criteria": null}'::jsonb else '{}'::jsonb end else c.x end
                            order by c.i), '[]'::jsonb)
    from c;
$$;
revoke all on function public._crm_radar_secondary(jsonb) from public, anon;
grant execute on function public._crm_radar_secondary(jsonb) to authenticated;

-- Bölüntü nesnesi: değeri hücre olan anahtarlar ve hücre dizileri (bands, other_currencies) tek bölüntü olarak ele alınır;
-- diğer anahtarlar (currency, stats) dokunulmadan kalır
create or replace function public._crm_radar_partition(p jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  with flat as (
    select e.key, 0::bigint as idx, e.value as x from jsonb_each(p) e
     where jsonb_typeof(e.value) = 'object' and (e.value ? 'suppressed' or e.value ? 'insufficient')
    union all
    select e.key, a.i, a.x
      from jsonb_each(p) e, jsonb_array_elements(case when jsonb_typeof(e.value) = 'array' then e.value else '[]'::jsonb end) with ordinality as a (x, i)
  ),
  num as (select f.*, row_number() over (order by f.key, f.idx) as n from flat f),
  sec as (select public._crm_radar_secondary(jsonb_agg(num.x order by num.n)) as arr from num),
  out as (select num.key, num.idx, (select sec.arr -> (num.n::int - 1) from sec) as x from num)
  select p || coalesce((select jsonb_object_agg(g.key, g.v) from (
             select o.key, case when max(o.idx) = 0 then (array_agg(o.x))[1] else jsonb_agg(o.x order by o.idx) end as v
               from out o group by o.key) g), '{}'::jsonb);
$$;
revoke all on function public._crm_radar_partition(jsonb) from public, anon;
grant execute on function public._crm_radar_partition(jsonb) to authenticated;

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
revoke all on function public._crm_radar_filters(jsonb) from public, anon;
grant execute on function public._crm_radar_filters(jsonb) to authenticated;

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
       and cu.deleted_at is null and cu.anonymized_at is null and cu.merged_into is null and cu.archived_at is null
       and c.listing_type = p_listing_type
       and (p_category is null or c.category is null or c.category = p_category)
       and (not coalesce(p_mine, false) or cu.assigned_to = (select auth.uid()))
  )
  select cr.id, cr.customer_id, cr.category, cr.property_type_ids, cr.location_any, cr.budget_min, cr.budget_max, cr.currency,
         cr.budget_any, cr.m2_min, cr.m2_max, cr.m2_any, cr.room_counts, cr.required_feature_ids, cr.preferred_feature_ids, cr.source
    from cr;
end;
$$;
revoke all on function public._crm_radar_active(uuid, public.listing_type, public.property_category, boolean) from public, anon;
grant execute on function public._crm_radar_active(uuid, public.listing_type, public.property_category, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- (4) Anlık görünüm
-- -----------------------------------------------------------------------------
-- base: etkin küme · loc: konumları · s: seçili coğrafya (profil ve üst kartlar) · dem / up_dem: bölge ve üst bölge talebi
-- (M-03, M-04a) · sup_g: arz (M-12; rid boş = alt bölgesi belirtilmemiş ilan) · bud / m2k / konut: profil (M-05…M-11).
-- Bantlar OD-7 (yalnız TRY; diğerinde tek açık bant). Konumsuz kovalar (M-04b/c) coğrafi süzgeçten bağımsız ve çift. Sonda ikincil bastırma.

commit;
select 'PARÇA 2/4 TAMAM' as durum;
