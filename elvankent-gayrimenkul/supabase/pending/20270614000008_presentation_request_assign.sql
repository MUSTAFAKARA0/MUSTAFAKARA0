-- =============================================================================
-- Akıllı Sunum: randevu isteğinin talebi, bildirimi alan danışmana atanır (SR)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya kendiliğinden uygulanmaz; yayın sahibin yazılı onayıyla
-- supabase/ops/presentation_request_assign/ runbook'u (01–05) ile yapılır.
--
-- Önce: sunumdan randevu isteyen ziyaretçinin talebi "Atanmadı" açılıyordu. Bildirim danışmana gidiyor, ama danışman yalnız kendine
--   atanan talepleri gördüğü için talebi açamıyordu (sahip ve yönetici görüyordu; kayıp yoktu).
-- Şimdi: bildirimin gittiği kişi (sunum müşterisinin etkin danışmanı, yoksa sunumu oluşturan etkin üye) talebin sorumlusu olur.
--   * Talep zaten birine atanmışsa değişmez. Uygun danışman yoksa ya da rolü talep işleyemiyorsa (leads.update) "Atanmadı" kalır.
--   * Yetki genişlemez: "own" kapsamında talep, danışmanın bugün göremediği mevcut bir müşteriye bağlanmışsa (ör. forma başka
--     danışmanın müşterisinin telefonu yazıldı ya da müşteri sunumdan sonra başkasına devredildi) atama yapılmaz. Danışmanın gördüğü
--     müşteri ve bu istekle açılan yeni müşteri kartı atamaya uygundur.
--   * Randevu kaydı danışmana talep üzerinden görünür (appointments.crm_scope: crm_lead_mine); ayrıca atanmaz.
--   * Aynı istek için tek bildirim: atama tetikleyicisinin yazdığı "Size talep atandı" bildirimi kaldırılır.
--   * Müşteri, talep, randevu, istek, olay, atama ve bildirim tek işlemdedir: biri başarısızsa hiçbiri yazılmaz.
--
-- Değişmeyenler: fonksiyonun imzası, yanıtları, yetkileri, sınırları ve bildirim kuralı; tablolar, politikalar, tetikleyiciler;
-- ESKİ TALEPLER (sayısı 01'de). Uygulama kodu değişmez: bu dosya yokken bugünkü davranış sürer.
-- Bağımlılık: 20270301000001 (presentations). 20261209000001 (customer_management) ve 20261229000001 (tasks_today) onun ön koşullarıdır.
-- Testler: tests/security/presentation-request-assign.test.mjs (SR-01…).
--
-- GERİ DÖNÜŞ: (05_rollback.sql; veri kaldırmaz: yapılmış atamalar kalır)
--   present_request_appointment 20270301000001'deki tanımına BİREBİR döner; yetkiler:
--   revoke all on function public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text) from public, anon, authenticated;
-- =============================================================================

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
