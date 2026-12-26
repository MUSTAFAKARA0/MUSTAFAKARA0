-- P4-1 03 · PARÇA 3/5 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin
  if to_regprocedure('public.listing_closed_visible(date,timestamp with time zone)') is not null then
    raise exception 'DUR: listing_fields kurulu — bu dosya onun sunum kuralını eski tanıma döndürür; önce listing_fields/05';
  end if;
  if not exists (select 1 from pg_trigger t where not t.tgisinternal and t.tgname = 'ac_collection_link_guard' and t.tgrelid = to_regclass('public.collections')) then raise exception 'DUR: önce PARÇA 2 çalıştırılmalı'; end if; end $sira$;
-- -----------------------------------------------------------------------------
-- (4) Ortak iç fonksiyonlar (hiçbir role çalıştırma hakkı yok)
-- -----------------------------------------------------------------------------
-- Dakikalık sayaç: true = sınırın içinde
create or replace function public._present_rate(p_bucket bytea, p_limit integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hits integer;
begin
  insert into public.collection_rate (bucket, window_start)
  values (p_bucket, date_trunc('minute', clock_timestamp()))
  on conflict (bucket, window_start) do update set hits = public.collection_rate.hits + 1
  returning hits into v_hits;
  return v_hits <= p_limit;
end;
$$;
revoke all on function public._present_rate(bytea, integer) from public, anon, authenticated, service_role;

-- Anahtarı çözer ve her çağrıda bütün kapıları uygular. status: ok | not_found | revoked | expired | rate_limited | invalid_request.
-- Bulunamayan, biçimi bozuk, askıdaki kurum ve paketi olmayan kurum AYNI yanıtı alır (not_found).
create or replace function public._present_resolve(p_token text, p_visitor bytea, out status text, out col public.collections)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash bytea;
begin
  if p_visitor is null or octet_length(p_visitor) <> 32 then
    status := 'invalid_request';
    return;
  end if;
  if p_token is not null and p_token ~ '^[A-Za-z0-9_-]{32,64}$' then
    v_hash := pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8'));
    select c.* into col from public.collections c where c.token_hash = v_hash;
  end if;
  if col.id is null then
    -- Hatalı anahtar denemesi: ziyaretçi başına dakikada 10
    status := case when public._present_rate(pg_catalog.sha256('\x00'::bytea || p_visitor), 10) then 'not_found' else 'rate_limited' end;
    col := null;
    return;
  end if;
  -- Ziyaretçi başına dakikada 30; ayrıca sunum başına toplam dakikada 300 (ziyaretçi kimliği değiştirilerek aşılamasın)
  if not public._present_rate(pg_catalog.sha256(v_hash || p_visitor), 30)
     or not public._present_rate(pg_catalog.sha256(v_hash || '\x01'::bytea), 300) then
    status := 'rate_limited';
    col := null;
    return;
  end if;
  if not exists (select 1 from public.organizations o where o.id = col.organization_id and o.status = 'active')
     or not coalesce((select e.site_open from public.org_entitlement_core(col.organization_id) e), false)
     or not exists (select 1 from public.org_feature_set_core(col.organization_id) f where f.feature_key = 'crm.collections') then
    status := 'not_found';
    col := null;
    return;
  end if;
  if col.revoked_at is not null then
    status := 'revoked';
    return;
  end if;
  if col.expires_at is null or col.expires_at < now()
     or (col.legacy_grace_until is not null and col.legacy_grace_until < now()) then
    status := 'expired';
    return;
  end if;
  status := 'ok';
end;
$$;
revoke all on function public._present_resolve(text, bytea) from public, anon, authenticated, service_role;

-- İlan bu sunumda VE sunumun kurumunda mı? p_must_be_live: yalnız yayındaki ilan (geri bildirim / randevu).
create or replace function public._present_item_ok(p_collection uuid, p_org uuid, p_property uuid, p_must_be_live boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.collection_items i
      join public.properties p on p.id = i.property_id
     where i.collection_id = p_collection and i.property_id = p_property
       and p.organization_id = p_org and p.deleted_at is null
       and ((p_must_be_live and p.status = 'published') or (not p_must_be_live and p.status in ('published', 'sold', 'rented')))
  );
$$;
revoke all on function public._present_item_ok(uuid, uuid, uuid, boolean) from public, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- (5) Ziyaretçi uçları (yalnız service_role)
-- -----------------------------------------------------------------------------
-- Sunumu okur. OLAY YAZMAZ, SAYAÇ ARTIRMAZ (önizleme / bot güvenli). Yayında olmayan ilanın kimliği ve notu dönmez.
create or replace function public.present_get(p_token text, p_visitor bytea)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_col public.collections;
begin
  select * into r from public._present_resolve(p_token, p_visitor);
  v_col := r.col;
  if r.status in ('revoked', 'expired') then
    return jsonb_build_object('status', r.status, 'organization_id', v_col.organization_id);
  elsif r.status <> 'ok' then
    return jsonb_build_object('status', r.status);
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'organization_id', v_col.organization_id,
    'title', v_col.title,
    'message', v_col.message,
    'created_at', v_col.created_at,
    'expires_at', v_col.expires_at,
    'agent_name', (select nullif(btrim(pr.full_name), '')
                     from public.profiles pr
                     join public.organization_members om on om.user_id = pr.id and om.organization_id = v_col.organization_id and om.status = 'active'
                    where pr.id = v_col.created_by),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'property_id', case when s.state = 'unavailable' then null else i.property_id end,
               'note', case when s.state = 'unavailable' then null else i.note end,
               'state', s.state,
               'reaction', case when s.state = 'unavailable' then null else f.reaction end)
             order by i.sort_order, i.created_at)
        from public.collection_items i
        join public.properties p on p.id = i.property_id and p.organization_id = v_col.organization_id and p.deleted_at is null
        cross join lateral (select case p.status when 'published' then 'active' when 'sold' then 'sold' when 'rented' then 'rented'
                                   else 'unavailable' end as state) s
        left join public.collection_feedback f on f.collection_id = i.collection_id and f.property_id = i.property_id
       where i.collection_id = v_col.id
    ), '[]'::jsonb),
    'removed', (select count(*)
                  from public.collection_items i
                  left join public.properties p on p.id = i.property_id and p.organization_id = v_col.organization_id
                 where i.collection_id = v_col.id and (p.id is null or p.deleted_at is not null))
  );
end;
$$;
revoke all on function public.present_get(text, bytea) from public, anon, authenticated;
grant execute on function public.present_get(text, bytea) to service_role;

-- Gerçek açılış işareti (tarayıcı kodu, sayfa görünür kaldıktan sonra gönderir). Ziyaretçi başına günde bir sayılır.
-- İlk açılışta (sunum başına BİR kez) sorumluya uygulama içi bildirim.
create or replace function public.present_seen(p_token text, p_visitor bytea)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_col public.collections;
  v_event bigint;
  v_first uuid;
  v_user uuid;
begin
  select * into r from public._present_resolve(p_token, p_visitor);
  v_col := r.col;
  if r.status <> 'ok' then
    return jsonb_build_object('status', r.status);
  end if;
  insert into public.collection_events (organization_id, collection_id, kind, visitor_key, event_day)
  values (v_col.organization_id, v_col.id, 'open', p_visitor, public.crm_local_date(now()))
  on conflict do nothing
  returning id into v_event;
  if v_event is null then
    return jsonb_build_object('status', 'ok', 'counted', false);
  end if;
  update public.collections set view_count = view_count + 1, last_viewed_at = now() where id = v_col.id;
  update public.collections set first_opened_at = now() where id = v_col.id and first_opened_at is null returning id into v_first;
  if v_first is not null then
    -- Alıcı: müşterinin güncel sorumlusu (devir sonrası doğru kişi); yoksa sunumu oluşturan. Etkin üye değilse bildirim yok.
    select coalesce(
             (select om.user_id from public.customers cu
                join public.organization_members om on om.organization_id = v_col.organization_id and om.user_id = cu.assigned_to and om.status = 'active'
               where cu.id = v_col.customer_id),
             (select om.user_id from public.organization_members om
               where om.organization_id = v_col.organization_id and om.user_id = v_col.created_by and om.status = 'active'))
      into v_user;
    if v_user is not null then
      insert into public.notifications (organization_id, user_id, kind, entity_id, dedupe_key)
      values (v_col.organization_id, v_user, 'collection_opened', v_col.id, 'collection_first_open:' || v_col.id)
      on conflict (user_id, dedupe_key) do nothing;
    end if;
  end if;
  return jsonb_build_object('status', 'ok', 'counted', true);
end;
$$;
revoke all on function public.present_seen(text, bytea) from public, anon, authenticated;
grant execute on function public.present_seen(text, bytea) to service_role;


commit;
select 'PARÇA 3/5 TAMAM' as durum;
