-- =============================================================================
-- Yayında olmayan sitenin ayarları ve ziyaretçi formunun ofis sınırı (KS)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya kendiliğinden uygulanmaz. Yayına sahibin yazılı onayı ve
-- supabase/ops/site_closed_guard/ betikleriyle alınır. Bekleyen paketlerin sonuncusudur; ötekilere dayanmaz.
--
--   1) public_tenant_settings: site yayında değilken (hazırlanıyor, bakım, askı) herkese açık yanıt yalnız bilgi sayfasında görünen
--      alanları taşır: ad, logo, site simgesi, renkler, telefon, e-posta. Ofisin üyeleri, platform yöneticisi ve sunucu için, yayındaki
--      sitelerde ise herkes için yanıt aynıdır.
--   2) submit_lead: bağlantı başına sınıra ek olarak ofis başına saatte en çok 60 site formu. Dolunca 'office_rate_limited' döner; ziyaretçi
--      telefona yönlenir. submit_search_request bu fonksiyonu kullandığı için aynı sınırdadır. Panelden eklenen talep, sunum randevusu ve
--      Excel etkilenmez.
--
-- Değişmeyenler: tablo, veri, politika, imza ve yetki. Tekrar çalıştırılabilir.
-- Bağımlılık: 20270616000003 (site_visibility) ve 20270615000002 (form_safety). Kod sırası: önce uygulama kodu; panel ve imzalı önizleme
-- yayında olmayan ofisin ayarlarını o sürümde sunucu istemcisiyle okur.
-- Sınama: tests/security/site-closed-guard.test.mjs (KS-01…).
--
-- GERİ DÖNÜŞ: iki fonksiyon önceki tanımına BİREBİR döndürülür. Gövdeler yalnız supabase/ops/site_closed_guard/05_rollback.sql içindedir;
-- aşağıdaki satırlar tek başına geri almaz:
--   grant execute on function public.public_tenant_settings(uuid) to anon, authenticated, service_role;
--   grant execute on function public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamptz,boolean,text,text) to service_role;
-- =============================================================================

create or replace function public.public_tenant_settings(p_org uuid)
returns setof public.organization_settings
language sql
stable
security definer
set search_path = ''
as $$
  select r.*
    from public.organization_settings s
    join public.organizations o on o.id = s.organization_id and o.status = 'active'
    cross join lateral jsonb_populate_record(null::public.organization_settings,
      case
        when o.id in (select a.id from public.active_org_ids() a(id))
          or (select auth.role()) = 'service_role'
          or o.id in (select m.id from public.member_org_ids() m(id))
          or (select public.is_super_admin())
          then to_jsonb(s) - 'updated_by'
        -- Bilgi sayfasının gösterdiği alanlar; zorunlu sütunlar boş dönmesin diye varsayılanlarıyla
        else jsonb_build_object('opening_hours', '[]'::jsonb, 'default_location_precision', 'approximate')
          || (select jsonb_object_agg(k.key, k.value) from jsonb_each(to_jsonb(s)) k
               where k.key in ('organization_id', 'display_name', 'logo_url', 'favicon_url', 'primary_color', 'accent_color', 'phone', 'email', 'updated_at'))
      end) r
   where s.organization_id = p_org;
$$;
revoke all on function public.public_tenant_settings(uuid) from public;
grant execute on function public.public_tenant_settings(uuid) to anon, authenticated, service_role;

create or replace function public.submit_lead(
  p_org uuid,
  p_full_name text,
  p_phone text,
  p_email text,
  p_message text,
  p_property_id uuid,
  p_source public.lead_source,
  p_intent public.lead_intent,
  p_details jsonb,
  p_appointment_at timestamptz,
  p_kvkk_consent boolean,
  p_ip_hash text,
  p_user_agent text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer uuid;
  v_lead uuid;
  v_property uuid;
  v_phone text := nullif(btrim(p_phone), '');
  v_email text := nullif(lower(btrim(p_email)), '');
  v_phone_key text;
  v_card public.customers;
  v_details jsonb := coalesce(p_details, '{}'::jsonb);
begin
  if p_kvkk_consent is not true then
    raise exception 'consent_required' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.organizations where id = p_org and status = 'active') then
    raise exception 'invalid_organization' using errcode = 'P0001';
  end if;
  if v_phone is null and v_email is null then
    raise exception 'contact_required' using errcode = 'P0001';
  end if;

  if p_ip_hash is not null then
    -- Say-sonra-ekle yarışı: aynı ofis ve aynı istemcinin eşzamanlı istekleri sıraya girer (submit_search_request ile aynı anahtar)
    perform pg_advisory_xact_lock(hashtextextended('karay.form:' || p_org::text || ':' || p_ip_hash, 0));
    if (select count(*) from public.leads
         where organization_id = p_org and ip_hash = p_ip_hash and created_at > now() - interval '10 minutes') >= 3
       or (select count(*) from public.leads
         where organization_id = p_org and ip_hash = p_ip_hash and created_at > now() - interval '24 hours') >= 10 then
      raise exception 'rate_limited' using errcode = 'P0001';
    end if;
  end if;

  -- Ofis başına saatlik üst sınır (KARAYS başvurusundaki kalıp): 60 = saat boyunca dakikada bir talep; bir ofisin olağan yoğunluğunun
  -- çok üstündedir. Yalnız site formları sayılır: panelden ve Excel'den eklenen talepte ip_hash yoktur, sunum randevusunun kendi sınırı
  -- vardır. Kilit sırası her zaman istemci → ofis; kilitten sonra sayılır, eşzamanlı istekler sınırı aşamaz.
  if p_ip_hash is not null and not (v_details ? 'presentation') then
    perform pg_advisory_xact_lock(hashtextextended('karay.form.org:' || p_org::text, 0));
    if (select count(*) from public.leads l
         where l.organization_id = p_org and l.created_at > now() - interval '1 hour'
           and l.ip_hash is not null and not (l.details ? 'presentation')) >= 60 then
      raise exception 'office_rate_limited' using errcode = 'P0001';
    end if;
  end if;

  -- Sadece bu organizasyonun yayındaki ilanlarına bağlanabilir
  select p.id into v_property from public.properties p
   where p.id = p_property_id and p.organization_id = p_org
     and p.status = 'published' and p.deleted_at is null;

  if p_appointment_at is not null and (
       p_appointment_at < now() + interval '1 hour' or p_appointment_at > now() + interval '120 days'
     ) then
    raise exception 'invalid_appointment_time' using errcode = 'P0001';
  end if;

  v_phone_key := nullif(right(regexp_replace(coalesce(v_phone, ''), '[^0-9]', '', 'g'), 10), '');
  if v_phone_key is not null then
    select id into v_customer from public.customers
     where organization_id = p_org and phone_key = v_phone_key and deleted_at is null
     order by created_at limit 1;
  end if;
  if v_customer is null and v_email is not null then
    select id into v_customer from public.customers
     where organization_id = p_org and email = v_email and deleted_at is null
     order by created_at limit 1;
  end if;

  if v_customer is null then
    insert into public.customers (organization_id, full_name, phone, email, source, kvkk_consent_at)
    values (p_org, left(btrim(p_full_name), 120), left(v_phone, 30), left(v_email, 160), p_source, now())
    returning id into v_customer;
  else
    -- Telefon / e-posta eşleşmesi kimliği KANITLAMAZ: var olan kartın iletişim bilgisi ve onay tarihi herkese açık formla değişmez.
    -- Formda yazılan ve karttan farklı olan bilgi ile bu gönderimin onay zamanı talepte durur; ofis kişiyle doğrular.
    select * into v_card from public.customers c where c.id = v_customer;
    v_details := v_details || jsonb_strip_nulls(jsonb_build_object(
      'submitted_name', case when lower(btrim(coalesce(p_full_name, ''))) <> lower(btrim(v_card.full_name)) then nullif(left(btrim(p_full_name), 120), '') end,
      'submitted_phone', case when v_phone_key is distinct from v_card.phone_key then left(v_phone, 30) end,
      'submitted_email', case when v_email is distinct from lower(v_card.email) then left(v_email, 160) end,
      'submitted_consent_at', now()));
  end if;

  insert into public.leads (organization_id, customer_id, property_id, status, source, intent, message,
                            details, ip_hash, user_agent)
  values (p_org, v_customer, v_property, 'new', p_source, p_intent, left(btrim(p_message), 3000),
          v_details, left(p_ip_hash, 128), left(p_user_agent, 400))
  returning id into v_lead;

  if p_appointment_at is not null then
    insert into public.appointments (organization_id, property_id, customer_id, lead_id, scheduled_at, status, note)
    values (p_org, v_property, v_customer, v_lead, p_appointment_at, 'requested', left(btrim(p_message), 2000));
  end if;

  if v_property is not null then
    insert into public.property_events (property_id, event_type, session_hash)
    values (v_property, case when p_appointment_at is not null then 'appointment_request'::public.property_event_type
                             else 'contact_form'::public.property_event_type end, p_ip_hash);
    insert into public.property_stats (property_id, contact_form_count) values (v_property, 1)
    on conflict (property_id) do update set contact_form_count = public.property_stats.contact_form_count + 1;
  end if;

  return v_lead;
end;
$$;
revoke execute on function public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamptz,boolean,text,text) from public, anon, authenticated;
grant execute on function public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamptz,boolean,text,text) to service_role;

notify pgrst, 'reload schema';
