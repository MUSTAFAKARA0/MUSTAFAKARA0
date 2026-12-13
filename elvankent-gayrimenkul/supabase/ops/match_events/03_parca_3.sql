-- P3-2 03 · PARÇA 3/5 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin if not exists (select 1 from pg_proc where proname = '_crm_match_pairs' and pronamespace = 'public'::regnamespace) then raise exception 'DUR: önce PARÇA 2 çalıştırılmalı'; end if; end $sira$;
-- -----------------------------------------------------------------------------
-- (4) Olay üretimi (tek amaçlı tanımlayıcı; hiçbir role çalıştırma hakkı yok)
-- -----------------------------------------------------------------------------
create or replace function public._match_refresh(p_org uuid, p_props uuid[], p_crits uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_props uuid[] := coalesce(p_props, '{}');
  v_crits uuid[] := coalesce(p_crits, '{}');
  v_events boolean;
  v_actor uuid := (select auth.uid());
begin
  if p_org is null or (cardinality(v_props) = 0 and cardinality(v_crits) = 0) then
    return;
  end if;
  -- Yeni olay / bildirim: match.core YAZILABİLİR ve abonelik tam / ek süre (kısıtlı ve askı: yok)
  v_events := public.org_has_feature_core(p_org, 'match.core')
              and coalesce((select e.phase from public.org_entitlement_core(p_org) e), 'suspended') in ('full', 'grace');
  -- Yeni olay üretilemiyor ve kapsamda mevcut satır yoksa: hiç hesaplama yapma (Başlangıç / kısıtlı ofis maliyetsiz)
  if not v_events and not exists (
       select 1 from public.match_events me
        where me.organization_id = p_org and (me.property_id = any (v_props) or me.criteria_id = any (v_crits))) then
    return;
  end if;

  with cur as materialized (
    select m.criteria_id, m.property_id, m.customer_id, m.price, m.currency
      from unnest(v_props) pid
      cross join lateral public._crm_match_pairs(p_org, null, pid) m
     where m.kind = 'exact'
    union
    select m.criteria_id, m.property_id, m.customer_id, m.price, m.currency
      from unnest(v_crits) cid
      cross join lateral public._crm_match_pairs(p_org, cid, null) m
     where m.kind = 'exact'
  ),
  gone as (
    update public.match_events me
       set state = 'stale', stale_at = now()
     where me.organization_id = p_org
       and (me.property_id = any (v_props) or me.criteria_id = any (v_crits))
       and me.state = 'active'
       and not exists (select 1 from cur c where c.criteria_id = me.criteria_id and c.property_id = me.property_id)
    returning me.id
  ),
  back as (
    update public.match_events me
       set state = 'active',
           reappeared_at = case when me.state = 'stale' then now() else me.reappeared_at end,
           stale_at = null,
           last_matched_at = now(),
           price_at_match = c.price,
           currency_at_match = c.currency
      from cur c
     where me.criteria_id = c.criteria_id and me.property_id = c.property_id
       and (me.state = 'stale' or me.price_at_match is distinct from c.price or me.currency_at_match is distinct from c.currency)
    returning me.id
  ),
  ins as (
    insert into public.match_events (organization_id, criteria_id, property_id, price_at_match, currency_at_match)
    select p_org, c.criteria_id, c.property_id, c.price, c.currency
      from cur c
     where v_events
       and not exists (select 1 from public.match_events me where me.criteria_id = c.criteria_id and me.property_id = c.property_id)
    on conflict (criteria_id, property_id) do nothing
    returning id, criteria_id, property_id
  )
  insert into public.notifications (organization_id, user_id, kind, entity_id, dedupe_key, actor_id)
  select p_org, cu.assigned_to, 'match_new', i.id, 'match:' || i.criteria_id || ':' || i.property_id, v_actor
    from ins i
    join public.search_criteria sc on sc.id = i.criteria_id
    join public.customers cu on cu.id = sc.customer_id
   where cu.assigned_to is not null
     and cu.assigned_to is distinct from v_actor
     and exists (select 1 from public.organization_members om
                  where om.organization_id = p_org and om.user_id = cu.assigned_to and om.status = 'active')
  on conflict (user_id, dedupe_key) do nothing;
end;
$$;
revoke all on function public._match_refresh(uuid, uuid[], uuid[]) from public, anon, authenticated, service_role;

-- Deyim düzeyi tetikleyici: değişen satırların kimlikleri kurum bazında toplanır; değerlendirme yalnız onlar için yapılır.
-- Hata → kayıt yine başarılı, sayaç artar (sahip kararı).
create or replace function public._match_refresh_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  a_org uuid[];
  a_pid uuid[];
  a_cid uuid[];
  r record;
begin
  -- Her dal yalnız o tetikleyicide tanımlı geçiş tablosunu kullanır (n_rows / o_rows)
  if tg_table_name = 'properties' and tg_op = 'INSERT' then
    select array_agg(n.organization_id), array_agg(n.id), array_agg(null::uuid) into a_org, a_pid, a_cid from n_rows n;
  elsif tg_table_name = 'properties' and tg_op = 'UPDATE' then
    select array_agg(n.organization_id), array_agg(n.id), array_agg(null::uuid) into a_org, a_pid, a_cid
      from n_rows n join o_rows o on o.id = n.id
     where (n.status, n.deleted_at, n.price, n.currency, n.listing_type, n.category, n.property_type_id, n.city_id,
            n.district_id, n.neighborhood_id, n.gross_m2, n.net_m2, n.room_count, n.living_room_count)
           is distinct from
           (o.status, o.deleted_at, o.price, o.currency, o.listing_type, o.category, o.property_type_id, o.city_id,
            o.district_id, o.neighborhood_id, o.gross_m2, o.net_m2, o.room_count, o.living_room_count);
  elsif tg_table_name = 'property_features' and tg_op = 'INSERT' then
    select array_agg(p.organization_id), array_agg(p.id), array_agg(null::uuid) into a_org, a_pid, a_cid
      from public.properties p where p.id in (select x.property_id from n_rows x);
  elsif tg_table_name = 'property_features' and tg_op = 'DELETE' then
    select array_agg(p.organization_id), array_agg(p.id), array_agg(null::uuid) into a_org, a_pid, a_cid
      from public.properties p where p.id in (select x.property_id from o_rows x);
  elsif tg_table_name = 'search_criteria' then
    select array_agg(n.organization_id), array_agg(null::uuid), array_agg(n.id) into a_org, a_pid, a_cid from n_rows n;
  elsif tg_table_name = 'search_criteria_locations' and tg_op = 'INSERT' then
    select array_agg(c.organization_id), array_agg(null::uuid), array_agg(c.id) into a_org, a_pid, a_cid
      from public.search_criteria c where c.id in (select x.criteria_id from n_rows x);
  elsif tg_table_name = 'search_criteria_locations' and tg_op = 'DELETE' then
    select array_agg(c.organization_id), array_agg(null::uuid), array_agg(c.id) into a_org, a_pid, a_cid
      from public.search_criteria c where c.id in (select x.criteria_id from o_rows x);
  end if;
  if a_org is null then
    return null;
  end if;
  for r in
    select u.org, array_agg(distinct u.pid) filter (where u.pid is not null) as props,
           array_agg(distinct u.cid) filter (where u.cid is not null) as crits
      from unnest(a_org, a_pid, a_cid) as u (org, pid, cid)
     group by u.org
  loop
    begin
      perform public._match_refresh(r.org, r.props, r.crits);
    exception when others then
      insert into public.match_refresh_failures (organization_id, sqlstate) values (r.org, left(sqlstate, 5));
    end;
  end loop;
  return null;
end;
$$;
revoke all on function public._match_refresh_trg() from public, anon, authenticated, service_role;


commit;
select 'PARÇA 3/5 TAMAM' as durum;
