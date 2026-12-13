-- P3-2 03 · PARÇA 4/5 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin if not exists (select 1 from pg_proc where proname = '_match_refresh_trg' and pronamespace = 'public'::regnamespace) then raise exception 'DUR: önce PARÇA 3 çalıştırılmalı'; end if; end $sira$;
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
create trigger zz_match_refresh_ins after insert on public.search_criteria
  referencing new table as n_rows for each statement execute function public._match_refresh_trg();
drop trigger if exists zz_match_refresh_upd on public.search_criteria;
create trigger zz_match_refresh_upd after update on public.search_criteria
  referencing old table as o_rows new table as n_rows for each statement execute function public._match_refresh_trg();
drop trigger if exists zz_match_refresh_ins on public.search_criteria_locations;
create trigger zz_match_refresh_ins after insert on public.search_criteria_locations
  referencing new table as n_rows for each statement execute function public._match_refresh_trg();
drop trigger if exists zz_match_refresh_del on public.search_criteria_locations;
create trigger zz_match_refresh_del after delete on public.search_criteria_locations
  referencing old table as o_rows for each statement execute function public._match_refresh_trg();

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
      begin
        perform public._match_refresh(new.organization_id, null, v_crits);
      exception when others then
        insert into public.match_refresh_failures (organization_id, sqlstate) values (new.organization_id, left(sqlstate, 5));
      end;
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


commit;
select 'PARÇA 4/5 TAMAM' as durum;
