-- =============================================================================
-- Sunumdan gelen randevu isteğinin ataması (supabase/pending/20270614000008_presentation_request_assign.sql, SR) — 3/5 UYGULAMA (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Yalnız bir fonksiyonun gövdesi değişir; tablo, politika, yetki ve mevcut talepler DEĞİŞMEZ.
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
  if not (to_regclass('public.collections') is not null and to_regclass('public.collection_appointment_requests') is not null
            and to_regclass('public.notifications') is not null and to_regclass('public.crm_settings') is not null
            and to_regprocedure('public.crm_lead_mine(uuid)') is not null and to_regprocedure('public.crm_notify_assignee()') is not null) then
    raise exception 'DUR: önce presentations ve ön koşulları uygulanmalı';
  end if;
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text)')), 'yok') not in ('860a340a60f0a8848fff65eed999d4f6', '0bfc2fc3d5c140dc2e5a2da12ca0020b') then
    raise exception 'DUR: present_request_appointment gövdesi incelenen sürümle aynı değil';
  end if;
end
$koruma$;

-- ---- 20270614000008_presentation_request_assign ------------------------------------------------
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
  -- SR: bildirimi alan danışman talebin de sorumlusu olur. Yalnız talep sahipsizse, danışman talep işleyebiliyorsa ve atama ona bugün
  -- göremediği bir müşteriyi AÇMIYORSA: ziyaretçi formuna yazılan telefon başka danışmanın müşterisine ait olabilir.
  if v_user is not null and exists (
    select 1
      from public.leads l
      join public.customers c on c.id = l.customer_id
      join public.organization_members om on om.organization_id = l.organization_id and om.user_id = v_user and om.status = 'active'
      join public.role_permissions rp on rp.role = om.role and rp.permission = 'leads.update'
      left join public.crm_settings s on s.organization_id = l.organization_id
     where l.id = v_lead
       and (om.role in ('owner', 'admin') or coalesce(s.agent_scope, 'own') = 'all'
            or c.assigned_to = v_user
            or (s.agent_scope = 'own_pool' and c.assigned_to is null)
            or c.created_at = now() -- müşteri kartı bu istekle açıldı (aynı işlem)
            -- crm_linked_customer_ids kuralı: müşterinin başka açık talebi / randevusu zaten bu danışmanda
            or exists (select 1 from public.leads x where x.customer_id = c.id and x.id <> v_lead and x.assigned_to = v_user
                          and x.deleted_at is null and x.status not in ('closed', 'cancelled'))
            or exists (select 1 from public.appointments a where a.customer_id = c.id and a.assigned_to = v_user and a.status in ('requested', 'confirmed')))
  ) then
    update public.leads l set assigned_to = v_user where l.id = v_lead and l.assigned_to is null;
    if found then
      -- Aynı istek için tek bildirim: atama tetikleyicisinin (zz_notify_assignee) yazdığı kaldırılır, aşağıdaki sunum bildirimi kalır
      delete from public.notifications n where n.user_id = v_user and n.kind = 'lead_assigned' and n.entity_id = v_lead;
    end if;
  end if;
  if v_user is not null then
    insert into public.notifications (organization_id, user_id, kind, entity_id, dedupe_key)
    values (v_col.organization_id, v_user, 'collection_appointment', v_col.id, 'collection_appt:' || p_request)
    on conflict (user_id, dedupe_key) do nothing;
  end if;
  return jsonb_build_object('status', 'ok', 'duplicate', false);
end;
$$;

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text)') and p.prosecdef and p.proconfig @> array['search_path=""']
              and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = '0bfc2fc3d5c140dc2e5a2da12ca0020b')
     or not (not has_function_privilege('anon', 'public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text)', 'execute') and not has_function_privilege('authenticated', 'public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text)', 'execute')
              and has_function_privilege('service_role', 'public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text)', 'execute')) then
    raise exception 'KONTROL: gövde özeti, öznitelikler ya da yetkiler beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
