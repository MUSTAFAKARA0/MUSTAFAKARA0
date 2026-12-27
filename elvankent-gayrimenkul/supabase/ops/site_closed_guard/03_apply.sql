-- =============================================================================
-- Yayında olmayan sitenin ayarları ve ziyaretçi formunun ofis sınırı (supabase/pending/20270621000001_site_closed_guard.sql, KS) — 3/5 UYGULAMA (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · uygulama kodu yayında · sahibin yazılı onayı.
-- Yalnız iki fonksiyon değişir; tablo, veri, politika, imza ve yetki DEĞİŞMEZ.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 03_apply.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

create temp table ks_once on commit drop as
  select (select string_agg(concat_ws(' · ', p.oid::regprocedure::text, 'sahip ' || pg_get_userbyid(p.proowner), case when p.prosecdef then 'definer' else 'invoker' end, p.provolatile::text, coalesce(array_to_string(p.proconfig, ','), 'ayar yok'), coalesce((select string_agg(x.a, ',' order by x.a) from (select unnest(p.proacl)::text as a) x), 'varsayılan yetki')), ' | ' order by p.proname) from pg_proc p where p.oid in (to_regprocedure('public.public_tenant_settings(uuid)'), to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)'))) as ozellik, (select concat_ws(' / ', (select count(*) from public.organizations), (select count(*) from public.organization_settings), (select count(*) from public.customers), (select count(*) from public.leads), (select count(*) from public.appointments))) as sayilar;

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
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.public_tenant_settings(uuid)')), 'yok') not in ('32233e351a67d4a87a3a65b652034cc6', '3b28a572f4a5f673cfd0f85a6ac88955') or coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)')), 'yok') not in ('98a94b1ff8158d1db4dfe5b2aa04ee99', 'f6effdac907b89f8dd2732ae6e6d88cf') then
    raise exception 'DUR: fonksiyon gövdesi incelenen sürüm değil (01''in 3. ve 4. satırı)';
  end if;
  if (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.public_tenant_settings(uuid)'), to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)')) and p.prosecdef and p.proconfig = array['search_path=""'] and p.provolatile = case when p.oid = to_regprocedure('public.public_tenant_settings(uuid)') then 's' else 'v' end) <> 2 or not (coalesce(has_function_privilege('anon', to_regprocedure('public.public_tenant_settings(uuid)'), 'execute') and has_function_privilege('authenticated', to_regprocedure('public.public_tenant_settings(uuid)'), 'execute') and has_function_privilege('service_role', to_regprocedure('public.public_tenant_settings(uuid)'), 'execute') and has_function_privilege('service_role', to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)'), 'execute') and not has_function_privilege('anon', to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)'), 'execute'), false)) or (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('public_tenant_settings', 'submit_lead')) <> 2 then
    raise exception 'DUR: fonksiyonların kipi, arama yolu, yetkisi ya da imzası beklenen değil (01''in 5. satırı)';
  end if;
  if not (to_regprocedure('public.member_org_ids()') is not null and to_regprocedure('public.is_super_admin()') is not null and to_regprocedure('auth.role()') is not null and exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.active_org_ids()') and p.prosrc like '%site_status%')) then
    raise exception 'DUR: önce site_visibility uygulanmalı (01''in 6. satırı)';
  end if;
end
$koruma$;

-- ---- 20270621000001_site_closed_guard ------------------------------------------------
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
-- ---- gövde sonu

do $kontrol$
begin
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.public_tenant_settings(uuid)')), 'yok') <> '3b28a572f4a5f673cfd0f85a6ac88955' or coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)')), 'yok') <> 'f6effdac907b89f8dd2732ae6e6d88cf' or (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.public_tenant_settings(uuid)'), to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)')) and p.prosecdef and p.proconfig = array['search_path=""'] and p.provolatile = case when p.oid = to_regprocedure('public.public_tenant_settings(uuid)') then 's' else 'v' end) <> 2 or not (coalesce(has_function_privilege('anon', to_regprocedure('public.public_tenant_settings(uuid)'), 'execute') and has_function_privilege('authenticated', to_regprocedure('public.public_tenant_settings(uuid)'), 'execute') and has_function_privilege('service_role', to_regprocedure('public.public_tenant_settings(uuid)'), 'execute') and has_function_privilege('service_role', to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)'), 'execute') and not has_function_privilege('anon', to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)'), 'execute'), false)) then
    raise exception 'KONTROL: gövde (04 ile aynı özet), kip, arama yolu ya da yetki beklenen değil; işlem geri alınıyor';
  end if;
  if (select ozellik from ks_once) is distinct from (select string_agg(concat_ws(' · ', p.oid::regprocedure::text, 'sahip ' || pg_get_userbyid(p.proowner), case when p.prosecdef then 'definer' else 'invoker' end, p.provolatile::text, coalesce(array_to_string(p.proconfig, ','), 'ayar yok'), coalesce((select string_agg(x.a, ',' order by x.a) from (select unnest(p.proacl)::text as a) x), 'varsayılan yetki')), ' | ' order by p.proname) from pg_proc p where p.oid in (to_regprocedure('public.public_tenant_settings(uuid)'), to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)'))) then
    raise exception 'KONTROL: fonksiyonların sahibi ya da yetkisi değişti; işlem geri alınıyor';
  end if;
  if (select sayilar from ks_once) is distinct from (select concat_ws(' / ', (select count(*) from public.organizations), (select count(*) from public.organization_settings), (select count(*) from public.customers), (select count(*) from public.leads), (select count(*) from public.appointments))) then
    raise exception 'KONTROL: kayıt sayıları işlem sırasında değişti; işlem geri alınıyor, yeniden deneyin';
  end if;
end
$kontrol$;

commit;
