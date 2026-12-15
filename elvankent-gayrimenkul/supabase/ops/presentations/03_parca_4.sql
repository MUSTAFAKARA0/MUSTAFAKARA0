-- P4-1 03 · PARÇA 4/5 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin if not exists (select 1 from pg_proc where proname = 'present_seen' and pronamespace = 'public'::regnamespace) then raise exception 'DUR: önce PARÇA 3 çalıştırılmalı'; end if; end $sira$;
-- İlan ayrıntısına bakıldı (ziyaretçi + ilan başına günde bir)
create or replace function public.present_view(p_token text, p_visitor bytea, p_property uuid)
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
  if r.status <> 'ok' then
    return jsonb_build_object('status', r.status);
  end if;
  if p_property is null or not public._present_item_ok(v_col.id, v_col.organization_id, p_property, false) then
    return jsonb_build_object('status', 'property_unavailable');
  end if;
  insert into public.collection_events (organization_id, collection_id, property_id, kind, visitor_key, event_day)
  values (v_col.organization_id, v_col.id, p_property, 'view_property', p_visitor, public.crm_local_date(now()))
  on conflict do nothing;
  return jsonb_build_object('status', 'ok');
end;
$$;
revoke all on function public.present_view(text, bytea, uuid) from public, anon, authenticated;
grant execute on function public.present_view(text, bytea, uuid) to service_role;

-- Geri bildirim: like | not_interested | clear. Yalnız yayındaki ilan. Eşleşmeyi DEĞİŞTİRMEZ (danışmana öneri).
create or replace function public.present_feedback(p_token text, p_visitor bytea, p_property uuid, p_reaction text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_col public.collections;
  v_old text;
begin
  select * into r from public._present_resolve(p_token, p_visitor);
  v_col := r.col;
  if r.status <> 'ok' then
    return jsonb_build_object('status', r.status);
  end if;
  if p_reaction is null or p_reaction not in ('like', 'not_interested', 'clear') then
    return jsonb_build_object('status', 'invalid_request');
  end if;
  if p_property is null or not public._present_item_ok(v_col.id, v_col.organization_id, p_property, true) then
    return jsonb_build_object('status', 'property_unavailable');
  end if;
  -- Tepki değişmiyorsa olay yazılmaz (aynı düğmeye yinelenen basış tabloyu büyütmesin)
  perform pg_advisory_xact_lock(hashtextextended('present-fb:' || v_col.id::text || ':' || p_property::text, 0));
  select f.reaction into v_old from public.collection_feedback f where f.collection_id = v_col.id and f.property_id = p_property;
  if coalesce(v_old, 'clear') = p_reaction then
    return jsonb_build_object('status', 'ok', 'reaction', case when p_reaction = 'clear' then null else p_reaction end);
  end if;
  if p_reaction = 'clear' then
    delete from public.collection_feedback where collection_id = v_col.id and property_id = p_property;
  else
    insert into public.collection_feedback (collection_id, property_id, organization_id, reaction)
    values (v_col.id, p_property, v_col.organization_id, p_reaction)
    on conflict (collection_id, property_id) do update set reaction = excluded.reaction, updated_at = now();
  end if;
  insert into public.collection_events (organization_id, collection_id, property_id, kind, visitor_key, event_day)
  values (v_col.organization_id, v_col.id, p_property, p_reaction, p_visitor, public.crm_local_date(now()));
  return jsonb_build_object('status', 'ok', 'reaction', case when p_reaction = 'clear' then null else p_reaction end);
end;
$$;
revoke all on function public.present_feedback(text, bytea, uuid, text) from public, anon, authenticated;
grant execute on function public.present_feedback(text, bytea, uuid, text) to service_role;

-- Randevu isteği. p_request: istemcinin ürettiği istek kimliği (tekrar gönderimde aynı). p_contact: sunucuda hesaplanan
-- HMAC(normalize edilmiş telefon / e-posta). status: ok (duplicate true/false) | already_received | rate_limited |
-- property_unavailable | consent_required | contact_required | invalid_appointment_time | requests_closed (kısıtlı abonelik) |
-- invalid_request | (kapı yanıtları).
create or replace function public.present_request_appointment(
  p_token text, p_visitor bytea, p_request uuid, p_property uuid, p_full_name text, p_phone text, p_email text, p_message text,
  p_appointment_at timestamptz, p_kvkk_consent boolean, p_contact bytea, p_ip_hash text, p_user_agent text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_col public.collections;
  v_day date := public.crm_local_date(now());
  v_existing public.collection_appointment_requests;
  v_lead uuid;
  v_intent public.lead_intent := 'other';
  v_user uuid;
begin
  select * into r from public._present_resolve(p_token, p_visitor);
  v_col := r.col;
  if r.status <> 'ok' then
    return jsonb_build_object('status', r.status);
  end if;
  if p_request is null or p_contact is null or octet_length(p_contact) <> 32 then
    return jsonb_build_object('status', 'invalid_request');
  end if;
  -- Eşzamanlı tekrarlar sıraya girer (sunum başına tek oturum ilerler)
  perform pg_advisory_xact_lock(hashtextextended('present:' || v_col.id::text, 0));
  select * into v_existing from public.collection_appointment_requests a where a.id = p_request;
  if found then
    if v_existing.collection_id = v_col.id then
      return jsonb_build_object('status', 'ok', 'duplicate', true);
    end if;
    return jsonb_build_object('status', 'invalid_request');
  end if;
  if exists (select 1 from public.collection_appointment_requests a
              where a.collection_id = v_col.id
                and coalesce(a.property_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(p_property, '00000000-0000-0000-0000-000000000000'::uuid)
                and a.contact_key = p_contact and a.event_day = v_day) then
    return jsonb_build_object('status', 'already_received');
  end if;
  if (select count(*) from public.collection_appointment_requests a where a.collection_id = v_col.id and a.event_day = v_day) >= 5 then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  if p_property is not null then
    if not public._present_item_ok(v_col.id, v_col.organization_id, p_property, true) then
      return jsonb_build_object('status', 'property_unavailable');
    end if;
    select case p.listing_type when 'rent' then 'rent'::public.lead_intent else 'buy'::public.lead_intent end
      into v_intent from public.properties p where p.id = p_property;
  end if;
  -- Mevcut güvenli akış: KVKK onayı, etkin kurum, iletişim bilgisi, hız sınırı, müşteri eşleştirme
  begin
    v_lead := public.submit_lead(v_col.organization_id, p_full_name, p_phone, p_email, p_message, p_property,
                                 'appointment'::public.lead_source, v_intent,
                                 jsonb_build_object('presentation', true, 'collection_id', v_col.id),
                                 p_appointment_at, p_kvkk_consent, p_ip_hash, p_user_agent);
  exception when sqlstate 'P0001' then
    if sqlerrm in ('consent_required', 'contact_required', 'rate_limited', 'invalid_appointment_time') then
      return jsonb_build_object('status', sqlerrm);
    elsif sqlerrm = 'subscription_restricted' then
      -- Mevcut abonelik kuralı: kısıtlı ofiste herkese açık talep ve randevu formları kapalıdır (burada da aşılmaz)
      return jsonb_build_object('status', 'requests_closed');
    end if;
    raise;
  end;
  insert into public.collection_appointment_requests (id, organization_id, collection_id, property_id, contact_key, lead_id, event_day)
  values (p_request, v_col.organization_id, v_col.id, p_property, p_contact, v_lead, v_day);
  update public.collections set appt_requests = appt_requests + 1 where id = v_col.id;
  insert into public.collection_events (organization_id, collection_id, property_id, kind, visitor_key, event_day)
  values (v_col.organization_id, v_col.id, p_property, 'appointment_request', p_visitor, v_day);
  select coalesce(
           (select om.user_id from public.customers cu
              join public.organization_members om on om.organization_id = v_col.organization_id and om.user_id = cu.assigned_to and om.status = 'active'
             where cu.id = v_col.customer_id),
           (select om.user_id from public.organization_members om
             where om.organization_id = v_col.organization_id and om.user_id = v_col.created_by and om.status = 'active'))
    into v_user;
  if v_user is not null then
    insert into public.notifications (organization_id, user_id, kind, entity_id, dedupe_key)
    values (v_col.organization_id, v_user, 'collection_appointment', v_col.id, 'collection_appt:' || p_request)
    on conflict (user_id, dedupe_key) do nothing;
  end if;
  return jsonb_build_object('status', 'ok', 'duplicate', false);
end;
$$;
revoke all on function public.present_request_appointment(text, bytea, uuid, uuid, text, text, text, text, timestamptz, boolean, bytea, text, text)
  from public, anon, authenticated;
grant execute on function public.present_request_appointment(text, bytea, uuid, uuid, text, text, text, text, timestamptz, boolean, bytea, text, text)
  to service_role;


commit;
select 'PARÇA 4/5 TAMAM' as durum;
