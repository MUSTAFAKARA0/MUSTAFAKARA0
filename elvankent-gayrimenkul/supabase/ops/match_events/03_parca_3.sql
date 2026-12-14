-- P3-2 03 · PARÇA 3/6 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin if not exists (select 1 from pg_proc where proname = '_crm_match_pairs' and pronamespace = 'public'::regnamespace) then raise exception 'DUR: önce PARÇA 2 çalıştırılmalı'; end if; end $sira$;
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


commit;
select 'PARÇA 3/6 TAMAM' as durum;
