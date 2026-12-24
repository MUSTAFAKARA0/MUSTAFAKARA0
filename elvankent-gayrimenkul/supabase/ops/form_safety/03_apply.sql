-- =============================================================================
-- Formlar ve hız sınırları (FS) — 3/5 UYGULAMA: supabase/pending/20270615000002_form_safety.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Yalnız dört fonksiyonun tanımı değişir: tablo kilidi yok, hiçbir kayıt değişmez. Kod önce ya da sonra yayımlanabilir.
--   Supabase SQL Editor: dosyanın TAMAMI tek sorgu olarak Run · psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 03_apply.sql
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
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)')), 'yok') not in ('eec0b1fea392406c75fc045255caaa3a', '98a94b1ff8158d1db4dfe5b2aa04ee99') then
    raise exception 'DUR: submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text) gövdesi incelenen sürümle aynı değil (ön koşul modülü eksik ya da farklı)';
  end if;
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_search_request(uuid,text,text,text,text,jsonb,boolean,boolean,uuid,text,text)')), 'yok') not in ('e42d1b755976bc57089b98af24c1ba3c', 'e442bfa2a210dc40448bf1d4d7e5adff') then
    raise exception 'DUR: submit_search_request(uuid,text,text,text,text,jsonb,boolean,boolean,uuid,text,text) gövdesi incelenen sürümle aynı değil (ön koşul modülü eksik ya da farklı)';
  end if;
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_platform_lead(text,text,text,text,text,text,text,boolean,text,text)')), 'yok') not in ('b8af9ad1a47033e43c6517f8d62e2fa5', '091dddf50503ad2668a4e7be50d9d2c6') then
    raise exception 'DUR: submit_platform_lead(text,text,text,text,text,text,text,boolean,text,text) gövdesi incelenen sürümle aynı değil (ön koşul modülü eksik ya da farklı)';
  end if;
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.auth_password_reset_allowed(text,text)')), 'yok') not in ('b8f5f69f400886f92f50ad5cbbcfee80', '5d49104424cb7066aa39b6caa509a6f7') then
    raise exception 'DUR: auth_password_reset_allowed(text,text) gövdesi incelenen sürümle aynı değil (ön koşul modülü eksik ya da farklı)';
  end if;
end
$koruma$;

-- ---- 20270615000002_form_safety ----------------------------------------------------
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

create or replace function public.submit_search_request(
  p_org uuid, p_full_name text, p_phone text, p_email text, p_message text, p_criteria jsonb,
  p_kvkk_consent boolean, p_marketing_consent boolean, p_request uuid, p_ip_hash text, p_user_agent text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lead uuid;
  v_customer uuid;
  v_fp text;
  v_phone_key text := nullif(right(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 10), '');
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_intent public.lead_intent;
  v_existing boolean := false;
  r public.search_criteria;
begin
  if p_request is null or p_criteria is null or jsonb_typeof(p_criteria) <> 'object' then
    raise exception 'invalid_criteria' using errcode = '22023';
  end if;
  -- Aynı ofis ve istemcinin eşzamanlı istekleri sayımdan ÖNCE sıraya girer (kilit sırası: istemci → istek → kişi)
  if p_ip_hash is not null then
    perform pg_advisory_xact_lock(hashtextextended('karay.form:' || p_org::text || ':' || p_ip_hash, 0));
  end if;
  -- Hız sınırı tekrar yolunda da (aynı isteğin sınırsız yeniden gönderimi ücretsiz olmasın); eşikler submit_lead ile aynı
  if p_ip_hash is not null
     and ((select count(*) from public.leads where organization_id = p_org and ip_hash = p_ip_hash and created_at > now() - interval '10 minutes') >= 3
       or (select count(*) from public.leads where organization_id = p_org and ip_hash = p_ip_hash and created_at > now() - interval '24 hours') >= 10) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  -- Eşzamanlı tekrarlar sıraya girer: aynı istek kimliği ve aynı kişi (telefon / e-posta) için tek oturum ilerler
  perform pg_advisory_xact_lock(hashtextextended(p_org::text || ':' || p_request::text, 0));
  perform pg_advisory_xact_lock(hashtextextended(p_org::text || ':sr:' || coalesce(v_phone_key, v_email, ''), 0));
  -- Aynı istek (çift tıklama, ağ tekrarı): ilk kayıt döner
  select s.lead_id into v_lead from public.search_criteria s where s.organization_id = p_org and s.request_id = p_request;
  if found then
    return jsonb_build_object('lead_id', v_lead, 'created', false);
  end if;
  -- Aynı kişi aynı kriteri 24 saat içinde tekrar gönderirse yeni kayıt açılmaz
  v_fp := public._crm_criteria_fingerprint(p_criteria);
  if v_phone_key is not null then
    select c.id into v_customer from public.customers c
     where c.organization_id = p_org and c.phone_key = v_phone_key and c.deleted_at is null order by c.created_at limit 1;
  end if;
  if v_customer is null and v_email is not null then
    select c.id into v_customer from public.customers c
     where c.organization_id = p_org and c.email = v_email and c.deleted_at is null order by c.created_at limit 1;
  end if;
  if v_customer is not null then
    select s.lead_id into v_lead from public.search_criteria s
     where s.customer_id = v_customer and s.source = 'web' and s.fingerprint = v_fp and s.created_at > now() - interval '24 hours'
     limit 1;
    if v_lead is not null then
      return jsonb_build_object('lead_id', v_lead, 'created', false);
    end if;
  end if;

  v_intent := case p_criteria ->> 'listing_type' when 'rent' then 'rent'::public.lead_intent else 'buy'::public.lead_intent end;
  -- Mevcut güvenli akış: KVKK onayı, etkin kurum, iletişim bilgisi, hız sınırı, müşteri eşleştirme, abonelik (aa0)
  v_lead := public.submit_lead(p_org, p_full_name, p_phone, p_email, p_message, null::uuid, 'website'::public.lead_source, v_intent,
                               jsonb_build_object('search_request', true), null::timestamptz, p_kvkk_consent, p_ip_hash, p_user_agent);
  select l.customer_id into v_customer from public.leads l where l.id = v_lead;
  -- Müşteri bu işlemde mi oluştu? (created_at varsayılanı işlem zamanıdır; submit_lead'in kendi eşleştirmesini de kapsar)
  v_existing := not exists (select 1 from public.customers c where c.id = v_customer and c.created_at = now());
  -- Pazarlama izni yalnız bu gönderimle oluşan müşteriye yazılır. Mevcut müşteride (telefon / e-posta eşleşmesi kimliği
  -- kanıtlamaz) yalnız talep ayrıntısına "istendi" notu düşer; ofis kişiyle doğrular.
  if p_marketing_consent is true then
    if v_existing then
      update public.leads set details = details || jsonb_build_object('marketing_consent_requested', true) where id = v_lead;
    else
      update public.customers set marketing_consent_at = coalesce(marketing_consent_at, now()) where id = v_customer;
    end if;
  end if;
  r.customer_id := v_customer;
  r.organization_id := p_org;
  r.lead_id := v_lead;
  r.fingerprint := v_fp;
  perform public._crm_criteria_write(r, p_criteria - 'notes' - 'title', 'web', p_request);
  return jsonb_build_object('lead_id', v_lead, 'created', true);
end;
$$;

create or replace function public.submit_platform_lead(
  p_kind text,
  p_full_name text,
  p_email text,
  p_phone text,
  p_company text,
  p_city text,
  p_message text,
  p_kvkk_consent boolean,
  p_ip_hash text,
  p_user_agent text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if coalesce(p_kvkk_consent, false) is not true then
    raise exception 'consent_required' using errcode = '22023';
  end if;
  if nullif(btrim(p_email), '') is null and nullif(btrim(p_phone), '') is null then
    raise exception 'contact_required' using errcode = '22023';
  end if;
  -- Hız sınırı: aynı IP özeti 10 dakikada 3, 24 saatte 10 talep; genel taşma: saatte 300
  if nullif(btrim(p_ip_hash), '') is null then
    raise exception 'ip_required' using errcode = '22023';
  end if;
  -- Say-sonra-ekle yarışı: tek kilit hem istemci hem genel (300 / saat) sayımını korur; işlem kısadır
  perform pg_advisory_xact_lock(hashtextextended('karay.form:platform', 0));
  if (
       (select count(*) from public.platform_leads where ip_hash = p_ip_hash and created_at > now() - interval '10 minutes') >= 3
    or (select count(*) from public.platform_leads where ip_hash = p_ip_hash and created_at > now() - interval '24 hours') >= 10) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  if (select count(*) from public.platform_leads where created_at > now() - interval '1 hour') >= 300 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  insert into public.platform_leads (kind, full_name, email, phone, company, city, message, kvkk_consent, ip_hash, user_agent)
  values (case when p_kind = 'demo' then 'demo' else 'info' end,
          btrim(p_full_name), lower(nullif(btrim(p_email), '')), nullif(btrim(p_phone), ''),
          nullif(btrim(p_company), ''), nullif(btrim(p_city), ''), nullif(btrim(p_message), ''),
          true, left(p_ip_hash, 64), left(p_user_agent, 400))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.auth_password_reset_allowed(p_email_hash text, p_ip_hash text default null)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_email_hash is null or p_email_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  if p_ip_hash is not null and (char_length(p_ip_hash) > 128 or p_ip_hash !~ '^[0-9a-f]+$') then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  -- Say-sonra-ekle yarışı: aynı adresin ve aynı istemcinin eşzamanlı istekleri sıraya girer. Sıra HER ZAMAN adres → istemci
  -- (karşılıklı bekleme olmaz)
  perform pg_advisory_xact_lock(hashtextextended('karay.reset:e:' || p_email_hash, 0));
  if p_ip_hash is not null then
    perform pg_advisory_xact_lock(hashtextextended('karay.reset:i:' || p_ip_hash, 0));
  end if;
  -- Aynı adres için saatte 3 istek (hesap var olsun olmasın)
  if (select count(*) from public.audit_logs a
       where a.organization_id is null and a.action = 'auth.password_reset_requested'
         and a.target_type = 'email_hash' and a.target_id = p_email_hash
         and a.created_at > now() - interval '1 hour') >= 3 then
    return false;
  end if;
  -- Aynı istemci (IP özeti) için saatte 10 istek
  if p_ip_hash is not null and (select count(*) from public.audit_logs a
       where a.organization_id is null and a.action = 'auth.password_reset_requested'
         and a.ip_hash = p_ip_hash and a.created_at > now() - interval '1 hour') >= 10 then
    return false;
  end if;
  insert into public.audit_logs (organization_id, actor_id, actor_label, action, target_type, target_id, metadata, ip_hash)
  values (null, null, null, 'auth.password_reset_requested', 'email_hash', p_email_hash, '{}'::jsonb, p_ip_hash);
  return true;
end;
$$;

-- Dört fonksiyon da yalnız sunucu anahtarıyla çağrılır (değişmedi; yineleme zararsız)
revoke execute on function public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text) from public, anon, authenticated;
revoke execute on function public.submit_search_request(uuid,text,text,text,text,jsonb,boolean,boolean,uuid,text,text) from public, anon, authenticated;
revoke execute on function public.submit_platform_lead(text,text,text,text,text,text,text,boolean,text,text) from public, anon, authenticated;
revoke execute on function public.auth_password_reset_allowed(text,text) from public, anon, authenticated;

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)')) is distinct from '98a94b1ff8158d1db4dfe5b2aa04ee99'
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_search_request(uuid,text,text,text,text,jsonb,boolean,boolean,uuid,text,text)')) is distinct from 'e442bfa2a210dc40448bf1d4d7e5adff'
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_platform_lead(text,text,text,text,text,text,text,boolean,text,text)')) is distinct from '091dddf50503ad2668a4e7be50d9d2c6'
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.auth_password_reset_allowed(text,text)')) is distinct from '5d49104424cb7066aa39b6caa509a6f7' then
    raise exception 'KONTROL: gövde özetleri beklenen değil; işlem geri alınıyor';
  end if;
  if (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)'), to_regprocedure('public.submit_search_request(uuid,text,text,text,text,jsonb,boolean,boolean,uuid,text,text)'), to_regprocedure('public.submit_platform_lead(text,text,text,text,text,text,text,boolean,text,text)'), to_regprocedure('public.auth_password_reset_allowed(text,text)')) and p.prosecdef and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute') and has_function_privilege('service_role', p.oid, 'execute')) <> 4 then
    raise exception 'KONTROL: fonksiyon yetkileri beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

select 'FS uygulandı' as sonuc;
