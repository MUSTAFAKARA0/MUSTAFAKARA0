-- P3-2 03 · PARÇA 5/6 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin if not exists (select 1 from pg_proc where proname = '_match_criteria_trg' and pronamespace = 'public'::regnamespace) then raise exception 'DUR: önce PARÇA 4 çalıştırılmalı'; end if; end $sira$;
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


commit;
select 'PARÇA 5/6 TAMAM' as durum;
