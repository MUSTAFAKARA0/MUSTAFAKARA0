-- =============================================================================
-- KARAYS Match olayları — 5/5 GERİ DÖNÜŞ (20270222000001_match_events.sql'i geri alır)
--
-- VERİ KORUMASI: eşleşme olayı, işaret geçmişi ya da eşleşme bildirimi VARSA geri dönüş DURUR (kontrolsüz veri kaybı yok).
-- Böyle bir durumda olay üretimini durdurmak için yalnız tetikleyiciler kaldırılabilir (README "yalnız tetikleyiciler"); veri
-- varken 05 DURUR ve işlem geri alınır, yani önceki tanımlar (P3-1 kuralı, P2-C1 politikası) da yeni hâlinde kalır.
-- Boşsa: tetikleyiciler, fonksiyonlar ve tablolar kaldırılır; P3-1 ortak kuralı (_crm_match_pairs), P2-C1 bildirim okuma
-- politikası ve bildirim türü kısıtı ÖNCEKİ tanımlarıyla birebir geri kurulur.
-- DURUR: P5-3 Talep Radar boşluk (crm_radar_gap) kuruluysa — önce demand_radar_gap/05_rollback.sql (boşluk, bu dosyanın geri
-- kurduğu kuralı sessizce kullanmaya başlamasın; geri dönüş sırası tek yönlü ve denetlenebilir kalsın).
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

-- Önce tetikleyiciler (tablo kilidi alınır, yeni olay yazılamaz), SONRA veri denetimi: arada olay kaybolmaz
drop trigger if exists zz_match_refresh_ins on public.properties;
drop trigger if exists zz_match_refresh_upd on public.properties;
drop trigger if exists zz_match_refresh_ins on public.property_features;
drop trigger if exists zz_match_refresh_del on public.property_features;
drop trigger if exists zz_match_refresh_ins on public.search_criteria;
drop trigger if exists zz_match_refresh_upd on public.search_criteria;
drop trigger if exists zz_match_refresh_ins on public.search_criteria_locations;
drop trigger if exists zz_match_refresh_del on public.search_criteria_locations;
drop trigger if exists zz_match_customer on public.customers;

do $koruma$
begin
  if to_regclass('public.match_events') is not null and (exists (select 1 from public.match_events) or exists (select 1 from public.match_event_history)) then
    raise exception 'DUR: eşleşme olayı ya da işaret geçmişi var — geri dönüş veri kaybına yol açar; yalnız tetikleyicileri kaldırın (README)';
  end if;
  if exists (select 1 from public.notifications where kind = 'match_new') then
    raise exception 'DUR: eşleşme bildirimi var — geri dönüş veri kaybına yol açar; yalnız tetikleyicileri kaldırın (README)';
  end if;
end
$koruma$;

do $boslik$
begin
  if to_regprocedure('public.crm_radar_gap(uuid,jsonb)') is not null then
    raise exception 'DUR: önce demand_radar_gap geri alınır (P5-3 boşluk _crm_match_pairs kullanır; demand_radar_gap/05_rollback.sql)';
  end if;
end
$boslik$;

drop table if exists public.match_refresh_failures;
drop table if exists public.match_event_history;
drop table if exists public.match_events;

-- P2-C1 bildirim okuma politikası (20261229000001_tasks_today.sql) birebir
drop policy if exists notifications_read on public.notifications;
create policy notifications_read on public.notifications for select to authenticated
  using (
    user_id = (select auth.uid())
    and organization_id in (select public.member_org_ids())
    and (kind not like 'task\_%' or organization_id in (select public.crm_task_org_ids(false)))
  );

-- Politika artık crm_match_org_ids kullanmıyor: fonksiyonlar kaldırılabilir
drop function if exists public._match_refresh_trg();
drop function if exists public._match_customer_trg();
drop function if exists public._match_criteria_trg();
drop function if exists public._match_refresh_safe(uuid, uuid[], uuid[]);
drop function if exists public._match_refresh(uuid, uuid[], uuid[]);
drop function if exists public.crm_match_mark(uuid, uuid, text, integer);
drop function if exists public.crm_match_inbox(text, integer);
drop function if exists public.crm_match_new_count();
drop function if exists public.crm_match_org_ids(boolean);

-- P3-1 ortak kuralı (20270208000001_match_core.sql) birebir
create or replace function public._crm_match_pairs(p_org uuid, p_criteria uuid, p_property uuid)
returns table (
  criteria_id uuid,
  customer_id uuid,
  property_id uuid,
  kind text,
  checks jsonb,
  preferred_hit int,
  preferred_total int,
  m2_basis text,
  m2_value int,
  price numeric,
  currency text,
  budget_gap numeric,
  sort_dist numeric,
  published_at timestamptz
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  -- Kapı HER çağrıda: iç fonksiyon da istemciden çağrılabilir (invoker zinciri için authenticated çalıştırma hakkı gerekir);
  -- paket / askı / izin kuralı bu yoldan da atlanamaz
  perform public._crm_match_gate(p_org);
  return query
  with cr as (
    select c.*
      from public.search_criteria c
      join public.customers cu on cu.id = c.customer_id
     where c.organization_id = p_org
       and (p_criteria is null or c.id = p_criteria)
       and c.status = 'active'
       and (c.valid_until is null or c.valid_until >= public.crm_local_date(now()))
       and cu.deleted_at is null and cu.anonymized_at is null and cu.merged_into is null
  ),
  pr as (
    select p.id, p.listing_type, p.category, p.property_type_id, p.city_id, p.district_id, p.neighborhood_id,
           p.price, p.currency::text as currency, p.gross_m2, p.net_m2, p.room_count, p.living_room_count, p.published_at
      from public.properties p
     where p.organization_id = p_org
       and (p_property is null or p.id = p_property)
       and p.status = 'published'
       and p.deleted_at is null
  ),
  pairs as (
    select c.id as cid, c.customer_id as cust, p.*, c.category as c_category, c.property_type_ids, c.location_any,
           c.budget_min, c.budget_max, c.budget_any, c.currency as c_currency, c.m2_min, c.m2_max, c.m2_any, c.room_counts,
           c.required_feature_ids, c.preferred_feature_ids
      from cr c
      join pr p on p.listing_type = c.listing_type
               and (c.category is null or p.category = c.category)
  ),
  evald as (
    select x.*,
      -- 4 tür
      case when x.property_type_ids is null then 'unknown' when cardinality(x.property_type_ids) = 0 then 'any'
           when x.property_type_id = any (x.property_type_ids) then 'ok' else 'fail' end as t_type,
      -- 5 konum
      case when x.location_any then 'any'
           when not exists (select 1 from public.search_criteria_locations l where l.criteria_id = x.cid) then 'unknown'
           when exists (select 1 from public.search_criteria_locations l
                         where l.criteria_id = x.cid and l.city_id = x.city_id
                           and (l.district_id is null or l.district_id = x.district_id)
                           and (l.neighborhood_id is null or l.neighborhood_id = x.neighborhood_id)) then 'ok'
           else 'fail' end as t_loc,
      -- 6 bütçe
      case when x.budget_any then 'any'
           when x.budget_min is null and x.budget_max is null then 'unknown'
           when x.c_currency <> x.currency then 'fail'
           when (x.budget_min is null or x.price >= x.budget_min) and (x.budget_max is null or x.price <= x.budget_max) then 'ok'
           when (x.budget_min is null or x.price >= x.budget_min * 0.9) and (x.budget_max is null or x.price <= x.budget_max * 1.1) then 'near'
           else 'fail' end as t_budget,
      -- 7 m² (brüt, yoksa net)
      case when x.gross_m2 is not null then 'gross' when x.net_m2 is not null then 'net' end as basis,
      coalesce(x.gross_m2, x.net_m2) as m2v,
      case when x.m2_any then 'any'
           when x.m2_min is null and x.m2_max is null then 'unknown'
           when coalesce(x.gross_m2, x.net_m2) is null then 'fail'
           when (x.m2_min is null or coalesce(x.gross_m2, x.net_m2) >= x.m2_min)
            and (x.m2_max is null or coalesce(x.gross_m2, x.net_m2) <= x.m2_max) then 'ok'
           else 'fail' end as t_m2,
      -- 8 oda (yalnız konut)
      case when x.room_counts is null then 'unknown' when cardinality(x.room_counts) = 0 then 'any'
           when x.category <> 'konut' then 'any'
           when x.room_count is null then 'fail'
           when exists (select 1 from unnest(x.room_counts) r
                         where (r = 0 and x.room_count = 1 and x.living_room_count = 0)
                            or (r between 1 and 9 and x.room_count = r and coalesce(x.living_room_count, 1) >= 1)
                            or (r >= 10 and x.room_count >= 10)) then 'ok'
           else 'fail' end as t_rooms,
      -- 9 özellikler
      case when cardinality(x.required_feature_ids) = 0 then 'any'
           when (select count(distinct f.feature_id) from public.property_features f
                  where f.property_id = x.id and f.feature_id = any (x.required_feature_ids))
                = (select count(distinct r) from unnest(x.required_feature_ids) r) then 'ok'
           else 'fail' end as t_req,
      (select count(distinct f.feature_id)::int from public.property_features f
        where f.property_id = x.id and f.feature_id = any (x.preferred_feature_ids)) as pref_hit,
      (select count(distinct r)::int from unnest(x.preferred_feature_ids) r) as pref_total
      from pairs x
  )
  select e.cid, e.cust, e.id,
         case when e.t_budget = 'near' then 'near' else 'exact' end,
         jsonb_build_object('listing_type', 'ok', 'category', case when e.c_category is null then 'any' else 'ok' end,
           'property_type', e.t_type, 'location', e.t_loc, 'budget', e.t_budget, 'm2', e.t_m2, 'rooms', e.t_rooms,
           'required_features', e.t_req),
         e.pref_hit, e.pref_total, e.basis, e.m2v, e.price, e.currency,
         case when e.t_budget = 'near' then
           case when e.budget_min is not null and e.price < e.budget_min then e.price - e.budget_min
                else e.price - e.budget_max end end,
         case when e.t_budget in ('ok', 'near') then abs(e.price - (coalesce(e.budget_min, e.budget_max) + coalesce(e.budget_max, e.budget_min)) / 2) end,
         e.published_at
    from evald e
   where e.t_type <> 'fail' and e.t_loc <> 'fail' and e.t_budget <> 'fail' and e.t_m2 <> 'fail'
     and e.t_rooms <> 'fail' and e.t_req <> 'fail';
end;
$$;
revoke all on function public._crm_match_pairs(uuid, uuid, uuid) from public, anon;
grant execute on function public._crm_match_pairs(uuid, uuid, uuid) to authenticated;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('task_assigned', 'task_due', 'task_overdue', 'task_reminder', 'lead_assigned', 'appointment_assigned'));

notify pgrst, 'reload schema';
commit;
