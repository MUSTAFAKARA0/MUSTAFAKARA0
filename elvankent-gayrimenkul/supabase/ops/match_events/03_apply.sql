-- =============================================================================
-- KARAYS Match olayları — 3/5 UYGULAMA: supabase/pending/20270222000001_match_events.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı · P3-1 (match_core) canlıda.
-- Üç tablo (boş başlar; GERİYE DÖNÜK OLAY YOK), tetikleyiciler, bildirim türü kısıtı, fonksiyonlar. Mevcut veri DEĞİŞMEZ.
-- Tetikleyici eklemek properties / property_features / search_criteria / search_criteria_locations / customers üzerinde
-- kısa ShareRowExclusive kilidi alır; 3 sn içinde alınamazsa hiçbir şey değişmeden durur (sakin saatte tekrar).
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
  if not (to_regprocedure('public.crm_match_for_criteria(uuid,boolean)') is not null and to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)') is not null and to_regclass('public.notifications') is not null and to_regprocedure('public.crm_task_org_ids(boolean)') is not null and to_regprocedure('public.org_feature_set_core(uuid)') is not null and to_regprocedure('public.org_entitlement_core(uuid)') is not null and to_regprocedure('public.crm_customer_visible(uuid)') is not null) then
    raise exception 'DUR: ön koşul eksik — önce match_core (P3-1), tasks_today, customer_management, subscription_entitlements, feature_matrix';
  end if;
end
$koruma$;

-- ---- 20270222000001_match_events ------------------------------------------------
create table if not exists public.match_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  criteria_id uuid not null references public.search_criteria (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  state text not null default 'active' check (state in ('active', 'stale')),
  status text not null default 'new' check (status in ('new', 'forwarded', 'dismissed')),
  status_by uuid references auth.users (id) on delete set null,
  status_at timestamptz,
  first_matched_at timestamptz not null default now(),
  last_matched_at timestamptz not null default now(),
  stale_at timestamptz,
  reappeared_at timestamptz,
  price_at_match numeric,
  currency_at_match text,
  version integer not null default 1,
  constraint match_events_pair unique (criteria_id, property_id)
);
create index if not exists match_events_org_idx on public.match_events (organization_id, state, status);
create index if not exists match_events_recent_idx on public.match_events (organization_id, (coalesce(reappeared_at, first_matched_at)) desc) where state = 'active';
create index if not exists match_events_property_idx on public.match_events (property_id);
create index if not exists match_events_status_by_idx on public.match_events (status_by) where status_by is not null;

create table if not exists public.match_event_history (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  match_event_id uuid not null references public.match_events (id) on delete cascade,
  status text not null check (status in ('new', 'forwarded', 'dismissed')),
  actor_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists match_event_history_event_idx on public.match_event_history (match_event_id, created_at);
create index if not exists match_event_history_org_idx on public.match_event_history (organization_id);
create index if not exists match_event_history_actor_idx on public.match_event_history (actor_id) where actor_id is not null;

create table if not exists public.match_refresh_failures (
  id bigint generated always as identity primary key,
  organization_id uuid references public.organizations (id) on delete cascade,
  occurred_at timestamptz not null default now(),
  sqlstate text not null check (char_length(sqlstate) <= 5)
);
create index if not exists match_refresh_failures_org_idx on public.match_refresh_failures (organization_id, occurred_at desc);

alter table public.match_events enable row level security;
alter table public.match_event_history enable row level security;
alter table public.match_refresh_failures enable row level security;
revoke all on public.match_events, public.match_event_history, public.match_refresh_failures from anon, authenticated;

-- Bildirim türü: match_new (mevcut türler aynen)
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('task_assigned', 'task_due', 'task_overdue', 'task_reminder', 'lead_assigned', 'appointment_assigned', 'match_new'));

-- -----------------------------------------------------------------------------
-- (2) Paket kümesi ve ortak kural kapısı
-- -----------------------------------------------------------------------------
-- Çağıranın MATCH kullanabildiği kurumlar. p_write=false: okunur (tam, ek süre, kısıtlı; askı hariç); p_write=true:
-- yazılabilir (paket yazılabilir VE abonelik tam / ek süre — kısıtlı ofis işaret koyamaz, sahip kararı 4). Politikada küme olarak sorgu başına bir kez hesaplanır.
create or replace function public.crm_match_org_ids(p_write boolean default false)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
    from public.organization_members m
   where m.user_id = (select auth.uid())
     and m.status = 'active'
     and exists (select 1 from public.org_feature_set_core(m.organization_id) f
                  where f.feature_key = 'match.core' and (not coalesce(p_write, false) or f.writable))
     and coalesce((select e.phase from public.org_entitlement_core(m.organization_id) e), 'suspended')
         in (case when coalesce(p_write, false) then 'full' else 'restricted' end, 'full', 'grace');
$$;
revoke all on function public.crm_match_org_ids(boolean) from public, anon;
grant execute on function public.crm_match_org_ids(boolean) to authenticated;

-- P3-1 ortak kuralı: gövde AYNI; yalnız kapı, tanımlayıcı tetikleyici zincirinde (fonksiyon sahibi) atlanır.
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
  -- Kapı: istemci (authenticated) ve service_role her çağrıda. Yalnız olay üretimi (_match_refresh, tanımlayıcı, hiçbir role
  -- çalıştırma hakkı yok) fonksiyon sahibi olarak bütün kriterleri değerlendirir; paket / abonelik kuralını orada uygular.
  if current_user not in ('postgres', 'supabase_admin') then
    perform public._crm_match_gate(p_org);
  end if;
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

-- -----------------------------------------------------------------------------
-- (3) Okuma politikaları
-- -----------------------------------------------------------------------------
drop policy if exists match_events_read on public.match_events;
create policy match_events_read on public.match_events for select to authenticated
  using (organization_id in (select public.crm_match_org_ids(false))
         and exists (select 1 from public.search_criteria c where c.id = criteria_id));
drop policy if exists match_event_history_read on public.match_event_history;
create policy match_event_history_read on public.match_event_history for select to authenticated
  using (organization_id in (select public.crm_match_org_ids(false))
         and exists (select 1 from public.match_events e where e.id = match_event_id));
-- match_refresh_failures: istemciye kapalı (yalnız işletim)
grant select on public.match_events, public.match_event_history to authenticated;

-- Bildirim okuma: P2-C1 kuralı aynen + eşleşme bildirimi yalnız MATCH okunabilen kurumda
drop policy if exists notifications_read on public.notifications;
create policy notifications_read on public.notifications for select to authenticated
  using (
    user_id = (select auth.uid())
    and organization_id in (select public.member_org_ids())
    and (kind not like 'task\_%' or organization_id in (select public.crm_task_org_ids(false)))
    and (kind <> 'match_new' or organization_id in (select public.crm_match_org_ids(false)))
  );

-- -----------------------------------------------------------------------------
-- (4) Olay üretimi (tek amaçlı tanımlayıcı; hiçbir role çalıştırma hakkı yok)
-- -----------------------------------------------------------------------------
-- Eşzamanlılık: kurum başına işlem kilidi (pg_advisory_xact_lock). İki işlem aynı kurumda aynı anda ilan ve kriter
-- değiştirirse ikincisi birincinin commit'ini bekler ve onun değişikliğini görerek değerlendirir (yazma çarpıklığı ve
-- kilit sırası sorunu yok). Bir deyimde 200'den fazla ilan / kriter değişirse olay üretilmez (sayaç 'P3OVF'); eşleşmeler
-- anlık sorguda (P3-1) görünmeye devam eder. Kullanıcı başına çağrı başına en çok 20 bildirim (P2-C1 görev kuralıyla aynı).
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
  if cardinality(v_props) + cardinality(v_crits) > 200 then
    -- Değerlendirme yapılmaz; kapsamdaki ETKİN olaylar ihtiyatla pasife alınır (uymayan ilan "Yeni"de kalmasın). Gerçekten
    -- uyanlar bir sonraki değişiklikte yeniden etkinleşir (işaret korunur, bildirim gitmez); anlık sorgu (P3-1) sürer.
    update public.match_events me
       set state = 'stale', stale_at = now()
     where me.organization_id = p_org and me.state = 'active'
       and (me.property_id = any (v_props) or me.criteria_id = any (v_crits));
    insert into public.match_refresh_failures (organization_id, sqlstate) values (p_org, 'P3OVF');
    return;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('karays.match:' || p_org::text, 0));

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
  ),
  recipients as (
    select i.id, i.criteria_id, i.property_id, cu.assigned_to as user_id,
           row_number() over (partition by cu.assigned_to order by i.property_id, i.criteria_id) as rn
      from ins i
      join public.search_criteria sc on sc.id = i.criteria_id
      join public.customers cu on cu.id = sc.customer_id
     where cu.assigned_to is not null
       and cu.assigned_to is distinct from v_actor
       and exists (select 1 from public.organization_members om
                    where om.organization_id = p_org and om.user_id = cu.assigned_to and om.status = 'active')
  )
  insert into public.notifications (organization_id, user_id, kind, entity_id, dedupe_key, actor_id)
  select p_org, r.user_id, 'match_new', r.id, 'match:' || r.criteria_id || ':' || r.property_id, v_actor
    from recipients r
   where r.rn <= 20
  on conflict (user_id, dedupe_key) do nothing;
end;
$$;
revoke all on function public._match_refresh(uuid, uuid[], uuid[]) from public, anon, authenticated, service_role;

-- Hata yalıtımı (sahip kararı): olay üretimi hata verirse kayıt yine başarılı; sayaca yazılamıyorsa o da yutulur.
-- Not: deyim zaman aşımı / iptal (57014) PL/pgSQL'de yakalanamaz; bunu 200 sınırı ve kurum kilidi önler.
create or replace function public._match_refresh_safe(p_org uuid, p_props uuid[], p_crits uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._match_refresh(p_org, p_props, p_crits);
exception when others then
  begin
    insert into public.match_refresh_failures (organization_id, sqlstate) values (p_org, left(sqlstate, 5));
  exception when others then
    null;
  end;
end;
$$;
revoke all on function public._match_refresh_safe(uuid, uuid[], uuid[]) from public, anon, authenticated, service_role;

-- İlan ve ilan özelliği: deyim düzeyi (toplu ekleme tek değerlendirme). Yalnız yayındaki / yayından çıkan ilanlar ve eşleşmeye
-- giren alanlar değişince değerlendirilir.
create or replace function public._match_refresh_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  -- Her dal yalnız o tetikleyicide tanımlı geçiş tablosunu kullanır (n_rows / o_rows)
  if tg_table_name = 'properties' and tg_op = 'INSERT' then
    for r in select n.organization_id as org, array_agg(n.id) as ids from n_rows n
              where n.status = 'published' and n.deleted_at is null group by n.organization_id order by n.organization_id loop
      perform public._match_refresh_safe(r.org, r.ids, null);
    end loop;
  elsif tg_table_name = 'properties' and tg_op = 'UPDATE' then
    for r in select n.organization_id as org, array_agg(n.id) as ids
               from n_rows n join o_rows o on o.id = n.id
              where (n.status = 'published' or o.status = 'published')
                and (n.status, n.deleted_at, n.price, n.currency, n.listing_type, n.category, n.property_type_id, n.city_id,
                     n.district_id, n.neighborhood_id, n.gross_m2, n.net_m2, n.room_count, n.living_room_count, n.organization_id)
                    is distinct from
                    (o.status, o.deleted_at, o.price, o.currency, o.listing_type, o.category, o.property_type_id, o.city_id,
                     o.district_id, o.neighborhood_id, o.gross_m2, o.net_m2, o.room_count, o.living_room_count, o.organization_id)
              group by n.organization_id order by n.organization_id loop
      perform public._match_refresh_safe(r.org, r.ids, null);
    end loop;
    -- Kurum değiştiren ilan (çok kurumlu üye): eski kurumdaki olaylar da yeniden değerlendirilir (pasife düşer)
    for r in select o.organization_id as org, array_agg(o.id) as ids
               from n_rows n join o_rows o on o.id = n.id
              where n.organization_id <> o.organization_id group by o.organization_id loop
      perform public._match_refresh_safe(r.org, r.ids, null);
    end loop;
  elsif tg_table_name = 'property_features' and tg_op = 'INSERT' then
    for r in select p.organization_id as org, array_agg(p.id) as ids from public.properties p
              where p.id in (select x.property_id from n_rows x) and p.status = 'published' group by p.organization_id loop
      perform public._match_refresh_safe(r.org, r.ids, null);
    end loop;
  elsif tg_table_name = 'property_features' and tg_op = 'DELETE' then
    for r in select p.organization_id as org, array_agg(p.id) as ids from public.properties p
              where p.id in (select x.property_id from o_rows x) and p.status = 'published' group by p.organization_id loop
      perform public._match_refresh_safe(r.org, r.ids, null);
    end loop;
  end if;
  return null;
end;
$$;
revoke all on function public._match_refresh_trg() from public, anon, authenticated, service_role;

-- Kriter ve kriter konumu: ERTELENMİŞ (commit anında) satır tetikleyicisi. Kriter kaydı satırı ve konumlarını ayrı deyimlerde
-- yazar; değerlendirme yazımın SONUNDA, kriterin son hâliyle bir kez yapılır (ara durumda "konum belirtilmemiş" sanılıp
-- yanlış olay / bildirim üretilmez). Aynı işlemde aynı kriter bir kez değerlendirilir (işlem yerel işaret).
create or replace function public._match_criteria_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_org uuid;
  v_done text;
  v_n integer;
begin
  -- Alan erişimi dallarda (tabloya göre NEW / OLD alanları farklı)
  if tg_table_name = 'search_criteria' then
    v_id := new.id;
  elsif tg_op = 'DELETE' then
    v_id := old.criteria_id;
  else
    v_id := new.criteria_id;
  end if;
  if v_id is null then
    return null;
  end if;
  v_done := coalesce(current_setting('karays.match_done', true), '');
  if position(v_id::text in v_done) > 0 then
    return null;
  end if;
  perform set_config('karays.match_done', left(v_done || ',' || v_id::text, 60000), true);
  -- İşlem başına en çok 200 kriter değerlendirilir (ilan tarafındaki sınırla aynı); fazlası ihtiyatla pasif + sayaç
  v_n := coalesce(nullif(current_setting('karays.match_crit_n', true), '')::int, 0) + 1;
  perform set_config('karays.match_crit_n', v_n::text, true);
  select c.organization_id into v_org from public.search_criteria c where c.id = v_id;
  if v_org is null then
    return null;
  end if;
  if v_n > 200 then
    update public.match_events me set state = 'stale', stale_at = now() where me.criteria_id = v_id and me.state = 'active';
    if v_n = 201 then
      insert into public.match_refresh_failures (organization_id, sqlstate) values (v_org, 'P3OVF');
    end if;
    return null;
  end if;
  perform public._match_refresh_safe(v_org, null, array[v_id]);
  return null;
end;
$$;
revoke all on function public._match_criteria_trg() from public, anon, authenticated, service_role;

-- Not: geçiş tablosu adları her tetikleyicide n_rows / o_rows; gövde yalnız tanımlı olanı kullanır (tg_op dalı).
-- PostgreSQL bir tetikleyicide geçiş tablosuyla tek olaya izin verir: olay başına ayrı tetikleyici.
drop trigger if exists zz_match_refresh_ins on public.properties;
create trigger zz_match_refresh_ins after insert on public.properties
  referencing new table as n_rows for each statement execute function public._match_refresh_trg();
drop trigger if exists zz_match_refresh_upd on public.properties;
create trigger zz_match_refresh_upd after update on public.properties
  referencing old table as o_rows new table as n_rows for each statement execute function public._match_refresh_trg();
drop trigger if exists zz_match_refresh_ins on public.property_features;
create trigger zz_match_refresh_ins after insert on public.property_features
  referencing new table as n_rows for each statement execute function public._match_refresh_trg();
drop trigger if exists zz_match_refresh_del on public.property_features;
create trigger zz_match_refresh_del after delete on public.property_features
  referencing old table as o_rows for each statement execute function public._match_refresh_trg();
drop trigger if exists zz_match_refresh_ins on public.search_criteria;
create constraint trigger zz_match_refresh_ins after insert on public.search_criteria
  deferrable initially deferred for each row execute function public._match_criteria_trg();
-- Yalnız eşleşmeye giren alanlar (başlık, not, öncelik, sürüm değişikliği yeniden değerlendirme yapmaz)
drop trigger if exists zz_match_refresh_upd on public.search_criteria;
create constraint trigger zz_match_refresh_upd after update on public.search_criteria
  deferrable initially deferred for each row
  when ((old.status, old.listing_type, old.category, old.property_type_ids, old.location_any, old.budget_min, old.budget_max,
         old.budget_any, old.currency, old.m2_min, old.m2_max, old.m2_any, old.room_counts, old.required_feature_ids,
         old.preferred_feature_ids, old.valid_until, old.customer_id)
        is distinct from
        (new.status, new.listing_type, new.category, new.property_type_ids, new.location_any, new.budget_min, new.budget_max,
         new.budget_any, new.currency, new.m2_min, new.m2_max, new.m2_any, new.room_counts, new.required_feature_ids,
         new.preferred_feature_ids, new.valid_until, new.customer_id))
  execute function public._match_criteria_trg();
drop trigger if exists zz_match_refresh_ins on public.search_criteria_locations;
create constraint trigger zz_match_refresh_ins after insert on public.search_criteria_locations
  deferrable initially deferred for each row execute function public._match_criteria_trg();
drop trigger if exists zz_match_refresh_del on public.search_criteria_locations;
create constraint trigger zz_match_refresh_del after delete on public.search_criteria_locations
  deferrable initially deferred for each row execute function public._match_criteria_trg();

-- Müşteri: silme / anonimleştirme / birleştirme → kriterleri yeniden değerlendirilir (pasife düşer).
-- Sorumlu değişince eski sorumlunun OKUNMAMIŞ eşleşme bildirimleri silinir (bağlantı üzerinden erişim de RLS ile kalkar).
create or replace function public._match_customer_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_crits uuid[];
begin
  if new.assigned_to is distinct from old.assigned_to and old.assigned_to is not null then
    delete from public.notifications n
     where n.user_id = old.assigned_to and n.kind = 'match_new' and n.read_at is null
       and n.entity_id in (select me.id from public.match_events me
                             join public.search_criteria c on c.id = me.criteria_id
                            where c.customer_id = new.id);
  end if;
  if (new.deleted_at, new.anonymized_at, new.merged_into) is distinct from (old.deleted_at, old.anonymized_at, old.merged_into) then
    select array_agg(c.id) into v_crits from public.search_criteria c where c.customer_id = new.id;
    if v_crits is not null then
      perform public._match_refresh_safe(new.organization_id, null, v_crits);
    end if;
  end if;
  return null;
end;
$$;
revoke all on function public._match_customer_trg() from public, anon, authenticated, service_role;
drop trigger if exists zz_match_customer on public.customers;
create trigger zz_match_customer after update of assigned_to, deleted_at, anonymized_at, merged_into on public.customers
  for each row execute function public._match_customer_trg();

-- -----------------------------------------------------------------------------
-- (5) İşaret: "müşteriye ilettim" (danışman beyanı) / "ilgisiz" / geri al
-- -----------------------------------------------------------------------------
create or replace function public.crm_match_mark(p_criteria uuid, p_property uuid, p_status text, p_expected_version integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_org uuid;
  v_cust uuid;
  e public.match_events;
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('new', 'forwarded', 'dismissed') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  select c.organization_id, c.customer_id into v_org, v_cust from public.search_criteria c where c.id = p_criteria;
  -- Görünmeyen kriter "yok" sayılır (varlığı sızdırılmaz)
  if v_org is null or not public.crm_customer_visible(v_cust) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not public.has_org_permission(v_org, 'leads.update') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_org not in (select public.crm_match_org_ids(false)) then
    raise exception 'feature_unavailable' using errcode = 'P0001', hint = 'KARAYS Match paketinizde bulunmuyor.';
  end if;
  if v_org not in (select public.crm_match_org_ids(true)) then
    raise exception 'subscription_restricted' using errcode = 'P0001', hint = 'Abonelik kısıtlı: eşleşmeler yalnız okunabilir.';
  end if;
  if not exists (select 1 from public.properties p where p.id = p_property and p.organization_id = v_org and p.deleted_at is null) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  select * into e from public.match_events me where me.criteria_id = p_criteria and me.property_id = p_property for update;
  if e.id is null then
    -- İlk kurulumda olay satırı olmayan mevcut eşleşme: yalnız ŞU AN kesin eşleşiyorsa açılır (bildirimsiz)
    if coalesce(p_expected_version, 0) <> 0 then
      raise exception 'version_conflict' using errcode = '40001';
    end if;
    if not exists (select 1 from public._crm_match_pairs(v_org, p_criteria, p_property) m where m.kind = 'exact') then
      raise exception 'not_matching' using errcode = 'P0001', hint = 'Bu ilan artık kesin eşleşme değil.';
    end if;
    insert into public.match_events (organization_id, criteria_id, property_id, status, status_by, status_at, price_at_match, currency_at_match)
    select v_org, p_criteria, p_property, p_status, v_uid, now(), p.price, p.currency::text
      from public.properties p where p.id = p_property
    on conflict (criteria_id, property_id) do nothing
    returning * into e;
    if e.id is null then
      raise exception 'version_conflict' using errcode = '40001';
    end if;
  else
    if p_expected_version is null or p_expected_version <> e.version then
      raise exception 'version_conflict' using errcode = '40001';
    end if;
    if e.status = p_status then
      return jsonb_build_object('id', e.id, 'status', e.status, 'version', e.version);
    end if;
    update public.match_events me
       set status = p_status, status_by = v_uid, status_at = now(), version = me.version + 1
     where me.id = e.id
    returning * into e;
  end if;
  insert into public.match_event_history (organization_id, match_event_id, status, actor_id) values (v_org, e.id, p_status, v_uid);
  -- Bu eşleşmenin okunmamış bildirimi artık iş yapıldığı için okundu sayılır (yalnız çağıranınki)
  update public.notifications n set read_at = now()
   where n.user_id = v_uid and n.kind = 'match_new' and n.entity_id = e.id and n.read_at is null;
  return jsonb_build_object('id', e.id, 'status', e.status, 'version', e.version);
end;
$$;
revoke all on function public.crm_match_mark(uuid, uuid, text, integer) from public, anon;
grant execute on function public.crm_match_mark(uuid, uuid, text, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- (6) Okuma: eşleşme kutusu ve Bugün sayısı (çağıranın yetkisiyle — RLS)
-- -----------------------------------------------------------------------------
-- p_tab: new | forwarded | dismissed | stale. "Canlı" = olay etkin VE kriter şu an etkin ve süresi dolmamış VE ilan yayında.
-- Pasif sekmesi canlı olmayan her şeyi gösterir. Müşteri adı yalnız çağıranın görebildiği müşteri için döner.
create or replace function public.crm_match_inbox(p_tab text default 'new', p_limit integer default 100)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  -- Sayımlar tek taramada (süzgeçli toplam); liste ayrı sorguda önce süzülür ve sınırlanır, ilan / müşteri bilgisi sonra eklenir
  with base as not materialized (
    select me.id, me.criteria_id, me.property_id, me.status, me.state, me.status_at, me.version, me.price_at_match,
           me.currency_at_match, me.first_matched_at, me.reappeared_at, me.stale_at, c.customer_id,
           (me.state = 'active' and c.status = 'active'
              and (c.valid_until is null or c.valid_until >= public.crm_local_date(now()))
              and p.status = 'published' and p.deleted_at is null) as live
      from public.match_events me
      join public.search_criteria c on c.id = me.criteria_id
      join public.properties p on p.id = me.property_id
  ),
  page as (
    select b.* from base b
     where case coalesce(p_tab, 'new') when 'stale' then not b.live else b.live and b.status = coalesce(p_tab, 'new') end
     order by coalesce(b.reappeared_at, b.first_matched_at) desc, b.id
     limit least(greatest(coalesce(p_limit, 100), 1), 200)
  )
  select jsonb_build_object(
    'counts', (select jsonb_build_object(
                 'new', count(*) filter (where b.live and b.status = 'new'),
                 'forwarded', count(*) filter (where b.live and b.status = 'forwarded'),
                 'dismissed', count(*) filter (where b.live and b.status = 'dismissed'),
                 'stale', count(*) filter (where not b.live)) from base b),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', g.id, 'criteria_id', g.criteria_id, 'property_id', g.property_id, 'customer_id', g.customer_id,
               'customer_name', cu.full_name, 'reference_no', p.reference_no, 'property_title', p.title,
               'price', p.price, 'currency', p.currency::text, 'price_at_match', g.price_at_match, 'currency_at_match', g.currency_at_match,
               'state', g.state, 'live', g.live, 'status', g.status, 'status_at', g.status_at, 'version', g.version,
               'first_matched_at', g.first_matched_at, 'reappeared_at', g.reappeared_at, 'stale_at', g.stale_at)
             order by coalesce(g.reappeared_at, g.first_matched_at) desc, g.id)
        from page g
        join public.customers cu on cu.id = g.customer_id
        join public.properties p on p.id = g.property_id), '[]'::jsonb));
$$;
revoke all on function public.crm_match_inbox(text, integer) from public, anon;
grant execute on function public.crm_match_inbox(text, integer) to authenticated;

-- Bugün kartı: çağıranın göreceği canlı "yeni" eşleşme sayısı (danışman: kendi müşterileri; own_pool / all kurallarıyla)
create or replace function public.crm_match_new_count()
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)::int
    from public.match_events me
    join public.search_criteria c on c.id = me.criteria_id
    join public.properties p on p.id = me.property_id
   where me.state = 'active' and me.status = 'new'
     and c.status = 'active' and (c.valid_until is null or c.valid_until >= public.crm_local_date(now()))
     and p.status = 'published' and p.deleted_at is null;
$$;
revoke all on function public.crm_match_new_count() from public, anon;
grant execute on function public.crm_match_new_count() to authenticated;

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not ((select count(*) from pg_class c where c.oid in (to_regclass('public.match_events'), to_regclass('public.match_event_history'), to_regclass('public.match_refresh_failures')) and c.relrowsecurity) = 3 and (select count(*) from pg_trigger t where not t.tgisinternal and t.tgname in ('zz_match_refresh_ins', 'zz_match_refresh_upd', 'zz_match_refresh_del', 'zz_match_customer')) = 9 and ((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public._match_refresh(uuid,uuid[],uuid[])')) is not distinct from 'b34276f0145e324b321df99e3005fbea' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)')) is not distinct from '0bd0ca205b0f259e8dcd5d44b28257d7' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_match_mark(uuid,uuid,text,integer)')) is not distinct from 'a0b566de820830957629b1fd18b97c1f' and (select prosecdef from pg_proc where oid = to_regprocedure('public._match_refresh(uuid,uuid[],uuid[])')) and not (select prosecdef from pg_proc where oid = to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)')) and (select proconfig from pg_proc where oid = to_regprocedure('public._match_refresh(uuid,uuid[],uuid[])')) = array['search_path=""'] and pg_get_userbyid((select proowner from pg_proc where oid = to_regprocedure('public._match_refresh(uuid,uuid[],uuid[])'))) in ('postgres', 'supabase_admin') and not has_function_privilege('authenticated', 'public._match_refresh_safe(uuid,uuid[],uuid[])', 'execute') and not has_function_privilege('authenticated', 'public._match_criteria_trg()', 'execute') and not has_function_privilege('authenticated', 'public._match_refresh_trg()', 'execute') and not has_function_privilege('authenticated', 'public._match_customer_trg()', 'execute') and (select proconfig from pg_proc where oid = to_regprocedure('public.crm_match_mark(uuid,uuid,text,integer)')) = array['search_path=""']) and (not has_function_privilege('authenticated', 'public._match_refresh(uuid,uuid[],uuid[])', 'execute') and not has_function_privilege('service_role', 'public._match_refresh(uuid,uuid[],uuid[])', 'execute') and not has_function_privilege('anon', 'public._match_refresh(uuid,uuid[],uuid[])', 'execute') and has_function_privilege('authenticated', 'public.crm_match_mark(uuid,uuid,text,integer)', 'execute') and not has_function_privilege('anon', 'public.crm_match_mark(uuid,uuid,text,integer)', 'execute') and has_function_privilege('authenticated', 'public.crm_match_inbox(text,integer)', 'execute') and not has_function_privilege('anon', 'public.crm_match_inbox(text,integer)', 'execute') and not has_table_privilege('authenticated', 'public.match_events', 'insert') and not has_table_privilege('authenticated', 'public.match_events', 'update') and not has_table_privilege('authenticated', 'public.match_refresh_failures', 'select')) and (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = to_regclass('public.notifications') and c.conname = 'notifications_kind_check') like '%match_new%') then
    raise exception 'KONTROL: tablolar, tetikleyiciler, gövde özetleri ya da yetkiler beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

-- Sonuç (Supabase SQL Editor ön analizi yeni tabloyu reddettiği için çalışma anında okunur)
select coalesce((select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.match_events', false, false, '') columns n text path 'n') x limit 1), 0) as olay_sayisi,
       (select count(*) from public.properties) as ilan_sayisi;
