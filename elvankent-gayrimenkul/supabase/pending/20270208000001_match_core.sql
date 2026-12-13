-- =============================================================================
-- P3-1 · KARAYS MATCH çekirdeği: yapılandırılmış arama kriteri ↔ yayındaki ilan eşleştirmesi (MC)
--
-- TEK ORTAK KURAL: _crm_match_pairs(org, kriter, ilan). Müşteriden ilana (crm_match_for_criteria) ve ilandan müşteriye
-- (crm_match_for_property) sorgular aynı fonksiyonu çağırır; bir çift iki yönde de aynı sonucu verir (MA-12 sınar).
--
-- Kurallar (P2-D anlamları: dizi NULL = belirtilmemiş, {} = fark etmez; aralık *_any = fark etmez, ikisi NULL = belirtilmemiş;
-- konum location_any = fark etmez, satır yok = belirtilmemiş). Belirtilmemiş ya da "fark etmez" koşul eşleşmeyi ENGELLEMEZ;
-- belirtilmiş koşul tutmazsa eşleşme YOKTUR. Her koşulun sonucu checks alanında: ok | any | unknown | fail (+ ayrıntı).
--   1 Kriter: durum etkin, geçerlilik tarihi (İstanbul günü) geçmemiş; müşteri silinmemiş, anonimleştirilmemiş, birleştirilmemiş
--   2 İlan: yalnız yayında (published) ve silinmemiş; aynı ofis
--   3 İlan türü (satılık / kiralık) aynı; kategori kriterde varsa aynı
--   4 Gayrimenkul türü: liste doluysa ilan türü listede
--   5 Konum: kriter konumlarından biri ilanı kapsar (il ⊃ ilçe ⊃ mahalle)
--   6 Bütçe: para birimi AYNI olmalı (kur çevrimi yok); fiyat [alt, üst] içinde (tek taraflı sınır geçerli, 0 geçerli sınır)
--   7 m²: belirtilmişse ilanın BRÜT m²'si, brüt yoksa NET m²'si karşılaştırılır ve hangisi olduğu m2_basis ile döner; ikisi de
--     yoksa koşul tutmaz (m² belirtilmemişse ilanda m² olmaması eşleşmeyi engellemez)
--   8 Oda (yalnız konut): 0 = stüdyo (salon sayısı AÇIKÇA 0, 1+0); 1–9 = n oda ve en az 1 salon (salon girilmemişse 1 sayılır;
--     2+0 "2 oda" değildir); 10 = 10 ve üzeri; ilanda oda yoksa koşul tutmaz
--   9 Zorunlu özelliklerin hepsi ilanda; tercih edilenlerden karşılanan sayısı sıralamada kullanılır
-- Bütçeye yakın (sahip kararı 1): diğer bütün koşullar tutar, para birimi aynı, fiyat bütçenin ±%10 dışında DEĞİL ama bütçe
-- aralığının dışında → kind = 'near'. Kesin eşleşme sayılarına, bildirimlere ve analitiğe KATILMAZ (P3-2 yalnız 'exact').
-- Sıralama (deterministik): kesin önce → tercih karşılanan ↓ → bütçe ortasına uzaklık ↑ → yayın tarihi ↓ → kimlik ↑.
--
-- Güvenlik: bütün fonksiyonlar SECURITY INVOKER (çağıranın RLS'i: kriter görünürlüğü P2-A own / own_pool / all, ofis üyeliği).
-- Ayrıca: leads.read izni + match.core paket hakkı (Profesyonel, Kurumsal; Başlangıç ve askı reddedilir: feature_unavailable).
-- Kısıtlı abonelik okuyabilir (okuma işlemi); askıdaki ofiste (aşama suspended) subscription_suspended. Yazma yok; yeni tablo yok; mevcut veri değişmez. Ziyaretçi (anon) çalıştıramaz.
-- Bildirimde / sonuçta müşteri iletişim bilgisi ve serbest metin (kriter başlığı, not) DÖNMEZ; müşteri adı yalnız ilan yönünde,
-- çağıranın zaten görebildiği müşteri için döner.
--
-- GERİ DÖNÜŞ:
--   drop function if exists public.crm_match_for_property(uuid, boolean);
--   drop function if exists public.crm_match_for_criteria(uuid, boolean);
--   drop function if exists public._crm_match_pairs(uuid, uuid, uuid);
--   drop function if exists public._crm_match_gate(uuid);
-- =============================================================================

-- Erişim kapısı: izin + paket (invoker; görünmeyen kayıt zaten RLS ile bulunmaz)
create or replace function public._crm_match_gate(p_org uuid)
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_org is null or not public.has_org_permission(p_org, 'leads.read') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.org_feature_set(p_org) f where f.feature_key = 'match.core') then
    raise exception 'feature_unavailable' using errcode = 'P0001', hint = 'KARAYS Match paketinizde bulunmuyor.';
  end if;
  -- Askıdaki ofis: eşleştirme kapalı. Kısıtlı (ek süre sonrası) ofis okuyabilir (sahip kararı 4).
  if coalesce((select e.phase from public.org_entitlement(p_org) e), 'suspended') = 'suspended' then
    raise exception 'subscription_suspended' using errcode = 'P0001', hint = 'Abonelik askıda: eşleştirme kapalı.';
  end if;
end;
$$;
revoke all on function public._crm_match_gate(uuid) from public, anon;
grant execute on function public._crm_match_gate(uuid) to authenticated;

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


-- Müşteri kriterinden ilanlara
create or replace function public.crm_match_for_criteria(p_criteria uuid, p_include_near boolean default true)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select c.organization_id into v_org from public.search_criteria c where c.id = p_criteria;
  if v_org is null then
    raise exception 'criteria_not_found' using errcode = 'P0002';
  end if;
  perform public._crm_match_gate(v_org);
  return (with m as materialized (select * from public._crm_match_pairs(v_org, p_criteria, null))
  select jsonb_build_object(
    'criteria_id', p_criteria,
    'exact_count', (select count(*) from m where m.kind = 'exact'),
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object(
               'property_id', m.property_id, 'kind', m.kind, 'checks', m.checks, 'preferred_hit', m.preferred_hit,
               'preferred_total', m.preferred_total, 'm2_basis', m.m2_basis, 'm2', m.m2_value, 'price', m.price,
               'currency', m.currency, 'budget_gap', m.budget_gap)
             order by (m.kind = 'near'), m.preferred_hit desc, m.sort_dist asc nulls last, m.published_at desc nulls last, m.property_id)
        from m
       where p_include_near or m.kind = 'exact'), '[]'::jsonb)));
end;
$$;
revoke all on function public.crm_match_for_criteria(uuid, boolean) from public, anon;
grant execute on function public.crm_match_for_criteria(uuid, boolean) to authenticated;

-- İlandan müşteri kriterlerine (yalnız çağıranın görebildiği müşteriler; iletişim bilgisi ve serbest metin dönmez)
create or replace function public.crm_match_for_property(p_property uuid, p_include_near boolean default true)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select p.organization_id into v_org from public.properties p where p.id = p_property;
  if v_org is null then
    raise exception 'property_not_found' using errcode = 'P0002';
  end if;
  perform public._crm_match_gate(v_org);
  return (with m as materialized (select * from public._crm_match_pairs(v_org, null, p_property))
  select jsonb_build_object(
    'property_id', p_property,
    'exact_count', (select count(*) from m where m.kind = 'exact'),
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object(
               'criteria_id', m.criteria_id, 'customer_id', m.customer_id, 'customer_name', cu.full_name, 'kind', m.kind,
               'checks', m.checks, 'preferred_hit', m.preferred_hit, 'preferred_total', m.preferred_total,
               'm2_basis', m.m2_basis, 'budget_gap', m.budget_gap)
             order by (m.kind = 'near'), m.preferred_hit desc, m.sort_dist asc nulls last, m.criteria_id)
        from m
        join public.customers cu on cu.id = m.customer_id
       where p_include_near or m.kind = 'exact'), '[]'::jsonb)));
end;
$$;
revoke all on function public.crm_match_for_property(uuid, boolean) from public, anon;
grant execute on function public.crm_match_for_property(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
