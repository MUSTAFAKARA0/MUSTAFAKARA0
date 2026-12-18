-- =============================================================================
-- P6-1 · Ödeme sağlayıcısı çekirdeği (PP): sağlayıcı alanları, fatura profili, plan eşlemesi, çevrimiçi ödeme kilidi ve
-- sırayı gözeten olay uygulama fonksiyonu
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya uygulanmaz. Yayına sahibin yazılı onayı ve
-- supabase/ops/payment_provider/ betikleriyle alınır. L'ye (20261207000001_subscription_entitlements.sql) dayanır.
--
-- Kapsam (P6_PLAN §7, ilk aşama; gerçek tahsilat YOK):
--   * subscriptions: billing_provider ('manual' varsayılan), provider_customer_ref, provider_subscription_ref
--     ((sağlayıcı, ref) tekil), billing_period (monthly / yearly). Manual satırda sağlayıcı referansı olamaz.
--   * subscription_payment_events: kind (payment_succeeded / payment_failed / payment_pending / subscription_cancelled /
--     refund), occurred_at (sağlayıcıdaki olay zamanı), payload_sha256 (ham gövdenin özeti; gövde saklanmaz). Eski satırlar
--     dokunulmadan kalır (yeni sütunlar boş). Mevcut tekillik kuralı (sağlayıcı, olay kimliği) korunur.
--   * org_billing_profiles: fatura bilgisi (en az veri; kart yok). RLS: yalnız billing.manage (ofis sahibi) ve süper
--     yönetici; anon hiçbir şey göremez. Değişiklik denetim kaydına yalnız alan adlarıyla yazılır (değer yazılmaz).
--   * plan_provider_refs: plan ↔ sağlayıcı plan kimliği eşlemesi; yalnız süper yönetici okur ve yazar.
--   * Bu dosyanın tablolarında (fatura profili, plan eşlemesi, eşleşmeyen olaylar) süper yönetici dalı yalnız aal2 oturumda
--     geçerlidir (is_super_admin() VE session_aal() = 'aal2'; MFA zorunluluğu kapalı olsa bile). billing.manage dalı değişmez.
--   * platform_settings.accept_online_payments: varsayılan FALSE (çevrimiçi ödeme kapalı). Yalnız aal2 oturumlu süper
--     yönetici (is_super_admin() VE session_aal() = 'aal2'; MFA zorunluluğu kapalı olsa bile) ya da veritabanı sahibi
--     oturumu (SQL Editor; SET ROLE yok) değiştirebilir; service_role dahil API rolleri değiştiremez. Kilit UPDATE, INSERT,
--     DELETE ve TRUNCATE yollarının hepsinde uygulanır (satır silip kilidi açık yeniden ekleme kapalı); her değişiklik
--     denetim kaydına yazılır.
--   * payment_unmatched_events: bizde eşlemesi olmayan sağlayıcı referansıyla gelen olay (kişisel veri yok: sağlayıcı, olay
--     kimliği, tür, olay zamanı, gövde özeti, referansın SHA-256 özeti). Tekil (sağlayıcı, olay kimliği); tekrar gelişte
--     deneme sayısı artar. Yalnız süper yönetici okur. Referans bağlanınca sağlayıcının yeniden gönderdiği olay uygulanır
--     ve kayıt çözüldü işaretlenir (uygulama bu durumda 503 döndürür: sağlayıcı yeniden dener).
--   * platform_apply_payment_event(): yalnız service_role ya da aal2 oturumlu süper yönetici (MFA zorunluluğu kapalı olsa
--     bile; B-1). Kurum, gövdedeki değere güvenilerek değil
--     bizim tablomuzdaki (sağlayıcı, provider_subscription_ref) eşlemesiyle bulunur (elle olayda açık kurum kimliği).
--     Aynı olay tekrar gelirse 'duplicate'. Sırasız gelen eski 'payment_failed' (son başarılı ödemeden eski) aboneliği
--     past_due YAPMAZ ('stale'). 'subscription_cancelled' → cancelled_at = olay zamanı, durum değişmez (dönem sonunda
--     iptal: aşama motoru renewal_at'e göre işler). 'refund' ve 'payment_pending' yalnız kaydedilir.
--
-- DEĞİŞMEYENLER: platform_record_payment_event, platform_set_org_plan, subscription_payment_events okuma kuralı,
-- enforce_subscription_limits, enforce_feature_matrix, enforce_subscription_policy. Mevcut abonelik ve olay satırları
-- güncellenmez (billing_provider sütunu sabit varsayılanla eklenir: tablo yeniden yazılmaz, tetikleyici çalışmaz).
--
-- Okuma kuralı notu: subscription_payment_events okuma politikası bu dosyada YENİDEN TANIMLANMAZ. Ayrı dal
-- (claude/karays-abonelik-sure-duzeltme, 20270524000001_subscription_term.sql) kuralı aal2 süper yönetici + billing.manage
-- yapar; PP aynı kuralı varsayar (fatura profili de billing.manage). Birleşme ve uygulama sırası: subscription_term →
-- payment_provider. ops/payment_provider 01 (8. satır) ve 03 ST uygulanmamışsa DUR verir; ST'nin 05'i PP kuruluysa DUR verir.
--
-- Tekrar çalıştırılabilir.
--
-- GERİ DÖNÜŞ: (05_rollback.sql; türlü ödeme olayı (manual dahil), eşleşmeyen olay, sağlayıcıya bağlı abonelik, plan eşlemesi,
--   fatura profili ya da açık kilit varsa DURUR)
--   drop trigger if exists platform_settings_online_payments_truncate_guard on public.platform_settings;
--   drop trigger if exists platform_settings_online_payments_guard on public.platform_settings;
--   drop function if exists public.platform_settings_online_payments_guard();
--   drop function if exists public.platform_apply_payment_event(text, text, public.payment_event_kind, timestamptz, text, uuid, timestamptz, numeric, public.currency_code, text);
--   drop table if exists public.payment_unmatched_events;
--   drop table if exists public.plan_provider_refs;
--   drop table if exists public.org_billing_profiles;
--   drop function if exists public.org_billing_profiles_audit();
--   drop function if exists public.org_billing_profiles_stamp();
--   drop index if exists public.subscription_payment_events_sub_kind_idx;
--   alter table public.subscription_payment_events drop constraint if exists subscription_payment_events_kind_status_check;
--   alter table public.subscription_payment_events drop column if exists payload_sha256;
--   alter table public.subscription_payment_events drop column if exists occurred_at;
--   alter table public.subscription_payment_events drop column if exists kind;
--   drop type if exists public.payment_event_kind;
--   drop index if exists public.subscriptions_provider_ref_key;
--   alter table public.subscriptions drop constraint if exists subscriptions_manual_without_refs_check;
--   alter table public.subscriptions drop column if exists billing_period;
--   alter table public.subscriptions drop column if exists provider_subscription_ref;
--   alter table public.subscriptions drop column if exists provider_customer_ref;
--   alter table public.subscriptions drop column if exists billing_provider;
--   alter table public.platform_settings drop column if exists accept_online_payments;
-- =============================================================================

alter table public.platform_settings
  add column if not exists accept_online_payments boolean not null default false;

comment on column public.platform_settings.accept_online_payments is
  'P6: çevrimiçi ödeme ikinci kilidi (varsayılan false). Kapalıyken ödeme ve webhook yolları kapalıdır (404). Yalnız süper yönetici değiştirir.';

-- Kilit: yalnız aal2 süper yönetici ya da veritabanı sahibi oturumu (SQL Editor / migration; SET ROLE yok).
-- service_role ve diğer API rolleri REDDEDİLİR. Satır silme ve TRUNCATE yalnız veritabanı sahibine açıktır; ekleme kilidi
-- açık olarak yalnız yetkiliye açıktır. (Definer içinde current_user sahibe döner; çağıranın rolü 'role' ayarından okunur.)
create or replace function public.platform_settings_online_payments_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner boolean := coalesce(nullif(current_setting('role', true), ''), 'none') in ('none', 'postgres', 'supabase_admin')
                     and session_user in ('postgres', 'supabase_admin');
  v_admin boolean := coalesce((select public.is_super_admin()), false) and (select public.session_aal()) = 'aal2';
  v_from boolean;
begin
  if tg_level = 'STATEMENT' or tg_op = 'DELETE' then
    if not v_owner then
      raise exception 'online_payments_flag_forbidden' using errcode = '42501',
        hint = 'Platform ayar satırı silinemez ve boşaltılamaz.';
    end if;
    if tg_op = 'DELETE' then
      return old;
    end if;
    return null;
  end if;
  if tg_op = 'UPDATE' then
    v_from := old.accept_online_payments;
    if new.accept_online_payments is not distinct from v_from then
      return new;
    end if;
  elsif not coalesce(new.accept_online_payments, false) then
    return new;
  end if;
  if not (v_owner or v_admin) then
    raise exception 'online_payments_flag_forbidden' using errcode = '42501',
      hint = 'Çevrimiçi ödeme kilidini yalnız iki adımlı doğrulanmış platform yöneticisi değiştirebilir.';
  end if;
  perform public.log_security_event(null, 'platform.online_payments', (select auth.uid()), 'platform_settings', 'accept_online_payments', null,
    jsonb_build_object('from', v_from, 'to', new.accept_online_payments, 'op', lower(tg_op)), null);
  return new;
end;
$$;

revoke all on function public.platform_settings_online_payments_guard() from public, anon, authenticated;

drop trigger if exists platform_settings_online_payments_guard on public.platform_settings;
create trigger platform_settings_online_payments_guard before insert or update or delete on public.platform_settings
  for each row execute function public.platform_settings_online_payments_guard();
drop trigger if exists platform_settings_online_payments_truncate_guard on public.platform_settings;
create trigger platform_settings_online_payments_truncate_guard before truncate on public.platform_settings
  for each statement execute function public.platform_settings_online_payments_guard();

-- Abonelik: sağlayıcı alanları (mevcut satırlar 'manual', referanslar boş)
alter table public.subscriptions
  add column if not exists billing_provider text not null default 'manual' check (billing_provider ~ '^[a-z][a-z0-9_]{1,30}$'),
  add column if not exists provider_customer_ref text check (provider_customer_ref is null or char_length(provider_customer_ref) between 1 and 200),
  add column if not exists provider_subscription_ref text check (provider_subscription_ref is null or char_length(provider_subscription_ref) between 1 and 200),
  add column if not exists billing_period text check (billing_period is null or billing_period in ('monthly', 'yearly'));

do $kisit$
begin
  alter table public.subscriptions add constraint subscriptions_manual_without_refs_check
    check (billing_provider <> 'manual' or (provider_customer_ref is null and provider_subscription_ref is null));
exception when duplicate_object then null;
end
$kisit$;

create unique index if not exists subscriptions_provider_ref_key
  on public.subscriptions (billing_provider, provider_subscription_ref) where provider_subscription_ref is not null;

-- Ödeme olayı türü (durumdan ayrı: abonelik iptali ≠ ödeme iptali; iade ayrı tür)
do $tip$
begin
  create type public.payment_event_kind as enum ('payment_succeeded', 'payment_failed', 'payment_pending', 'subscription_cancelled', 'refund');
exception when duplicate_object then null;
end
$tip$;

alter table public.subscription_payment_events
  add column if not exists kind public.payment_event_kind,
  add column if not exists occurred_at timestamptz,
  add column if not exists payload_sha256 text check (payload_sha256 is null or payload_sha256 ~ '^[0-9a-f]{64}$');

do $kisit$
begin
  -- Eski satırlar (kind boş) etkilenmez; yeni türlü satırda olay zamanı zorunlu ve durum türle tutarlı
  alter table public.subscription_payment_events add constraint subscription_payment_events_kind_status_check
    check (kind is null or (occurred_at is not null and (
      (kind = 'payment_succeeded' and status = 'succeeded')
      or (kind = 'payment_failed' and status = 'failed')
      or (kind = 'payment_pending' and status = 'pending')
      or (kind in ('subscription_cancelled', 'refund') and status = 'cancelled'))));
exception when duplicate_object then null;
end
$kisit$;

create index if not exists subscription_payment_events_sub_kind_idx on public.subscription_payment_events (subscription_id, status, occurred_at);

-- Fatura bilgisi (KVKK: en az veri; kart, doğum tarihi vb. YOK)
create table if not exists public.org_billing_profiles (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  legal_name text not null check (char_length(btrim(legal_name)) between 2 and 200),
  tax_kind text not null check (tax_kind in ('vkn', 'tckn')),
  tax_number text not null check ((tax_kind = 'vkn' and tax_number ~ '^[0-9]{10}$') or (tax_kind = 'tckn' and tax_number ~ '^[1-9][0-9]{10}$')),
  tax_office text check (tax_office is null or char_length(btrim(tax_office)) between 2 and 100),
  city text check (city is null or char_length(btrim(city)) between 2 and 80),
  district text check (district is null or char_length(btrim(district)) between 2 and 80),
  address_line text not null check (char_length(btrim(address_line)) between 5 and 300),
  billing_email text not null check (char_length(billing_email) between 3 and 254 and billing_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists org_billing_profiles_updated_by_idx on public.org_billing_profiles (updated_by);

alter table public.org_billing_profiles enable row level security;
revoke all on public.org_billing_profiles from public, anon, authenticated;
grant select, delete on public.org_billing_profiles to authenticated;
grant insert (organization_id, legal_name, tax_kind, tax_number, tax_office, city, district, address_line, billing_email) on public.org_billing_profiles to authenticated;
grant update (legal_name, tax_kind, tax_number, tax_office, city, district, address_line, billing_email) on public.org_billing_profiles to authenticated;

drop policy if exists org_billing_profiles_access on public.org_billing_profiles;
-- Süper yönetici dalı yalnız aal2 oturumda (B-1 sınıfı: MFA zorunluluğu kapalıyken is_super_admin() aal1'de de true döner)
create policy org_billing_profiles_access on public.org_billing_profiles
  for all to authenticated
  using (((select public.is_super_admin()) and (select public.session_aal()) = 'aal2') or organization_id in (select public.user_org_ids('billing.manage')))
  with check (((select public.is_super_admin()) and (select public.session_aal()) = 'aal2') or organization_id in (select public.user_org_ids('billing.manage')));

-- Değiştiren ve zaman sunucuda yazılır (istemci değeri yok sayılır)
create or replace function public.org_billing_profiles_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_by := (select auth.uid());
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.created_at := now();
  else
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

revoke all on function public.org_billing_profiles_stamp() from public, anon, authenticated;

-- Denetim: yalnız değişen alan ADLARI (vergi numarası, adres gibi değerler denetim kaydına yazılmaz)
create or replace function public.org_billing_profiles_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fields jsonb;
begin
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_agg(n.key order by n.key), '[]'::jsonb) into v_fields
      from jsonb_each(to_jsonb(new)) n
     where n.key not in ('updated_at', 'updated_by', 'created_at')
       and n.value is distinct from (to_jsonb(old) -> n.key);
  else
    v_fields := '[]'::jsonb;
  end if;
  perform public.write_audit(coalesce(new.organization_id, old.organization_id),
    case tg_op when 'INSERT' then 'billing_profile.created' when 'DELETE' then 'billing_profile.deleted' else 'billing_profile.updated' end,
    'billing_profile', coalesce(new.organization_id, old.organization_id)::text, null, jsonb_build_object('fields', v_fields));
  return null;
end;
$$;

revoke all on function public.org_billing_profiles_audit() from public, anon, authenticated;

drop trigger if exists org_billing_profiles_stamp on public.org_billing_profiles;
create trigger org_billing_profiles_stamp before insert or update on public.org_billing_profiles
  for each row execute function public.org_billing_profiles_stamp();
drop trigger if exists org_billing_profiles_audit on public.org_billing_profiles;
create trigger org_billing_profiles_audit after insert or update or delete on public.org_billing_profiles
  for each row execute function public.org_billing_profiles_audit();

-- Plan ↔ sağlayıcı plan kimliği (yalnız süper yönetici; kiracıya kapalı)
create table if not exists public.plan_provider_refs (
  plan_id text not null references public.plans (id) on update cascade on delete cascade,
  provider text not null check (provider ~ '^[a-z][a-z0-9_]{1,30}$' and provider <> 'manual'),
  billing_period text not null check (billing_period in ('monthly', 'yearly')),
  provider_plan_ref text not null check (char_length(provider_plan_ref) between 1 and 200),
  created_at timestamptz not null default now(),
  primary key (plan_id, provider, billing_period),
  constraint plan_provider_refs_ref_key unique (provider, provider_plan_ref)
);

alter table public.plan_provider_refs enable row level security;
revoke all on public.plan_provider_refs from public, anon, authenticated;
grant select, insert, update, delete on public.plan_provider_refs to authenticated;

drop policy if exists plan_provider_refs_platform on public.plan_provider_refs;
create policy plan_provider_refs_platform on public.plan_provider_refs
  for all to authenticated
  using (((select public.is_super_admin()) and (select public.session_aal()) = 'aal2'))
  with check (((select public.is_super_admin()) and (select public.session_aal()) = 'aal2'));

-- Eşleşmeyen olaylar (O-1): kurum bilinmez; kişisel veri yok. Yalnız süper yönetici okur; yazım yalnız apply fonksiyonuyla.
create table if not exists public.payment_unmatched_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider ~ '^[a-z][a-z0-9_]{1,30}$'),
  provider_event_id text not null check (char_length(provider_event_id) between 1 and 200),
  kind public.payment_event_kind not null,
  occurred_at timestamptz not null,
  payload_sha256 text check (payload_sha256 is null or payload_sha256 ~ '^[0-9a-f]{64}$'),
  subscription_ref_sha256 text not null check (subscription_ref_sha256 ~ '^[0-9a-f]{64}$'),
  attempts integer not null default 1 check (attempts >= 1),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  resolved_at timestamptz,
  constraint payment_unmatched_events_provider_event_key unique (provider, provider_event_id)
);

create index if not exists payment_unmatched_events_open_idx on public.payment_unmatched_events (last_seen_at desc) where resolved_at is null;

alter table public.payment_unmatched_events enable row level security;
revoke all on public.payment_unmatched_events from public, anon, authenticated;
grant select on public.payment_unmatched_events to authenticated;

drop policy if exists payment_unmatched_events_platform_read on public.payment_unmatched_events;
create policy payment_unmatched_events_platform_read on public.payment_unmatched_events
  for select to authenticated
  using (((select public.is_super_admin()) and (select public.session_aal()) = 'aal2'));

-- Ödeme olayı uygulama (P6). Tekil (sağlayıcı, olay kimliği); kurum başına sırayla (L ile aynı kilit anahtarı).
-- Sonuçlar: duplicate · applied · no_extension · past_due · stale · cancel_scheduled · recorded · inactive_subscription ·
-- no_subscription · unknown_subscription (eşleşmeyen referans: payment_unmatched_events'e tekil yazılır, hak değişmez)
create or replace function public.platform_apply_payment_event(
  p_provider text,
  p_event_id text,
  p_kind public.payment_event_kind,
  p_occurred_at timestamptz,
  p_subscription_ref text default null,
  p_org uuid default null,
  p_period_end timestamptz default null,
  p_amount numeric default null,
  p_currency public.currency_code default null,
  p_payload_sha256 text default null
)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_sub record;
  v_event uuid;
  v_status public.payment_event_status;
  v_last_ok timestamptz;
  v_last_fail timestamptz;
  v_result text;
begin
  -- Süper yönetici yalnız aal2 oturumla (B-1): MFA zorunluluğu kapalıyken is_super_admin() aal1 oturumda da true döner;
  -- olay uygulama (dönem uzatma, past_due, iptal) bu bayrağa bağlı bırakılmaz. Webhook yolu service_role'dür.
  if not ((select auth.role()) = 'service_role'
          or ((select public.is_super_admin()) and (select public.session_aal()) = 'aal2')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_provider is null or p_provider !~ '^[a-z][a-z0-9_]{1,30}$' or p_kind is null
     or p_event_id is null or char_length(p_event_id) not between 1 and 200 then
    raise exception 'invalid_event' using errcode = '22023';
  end if;
  if p_occurred_at is null or p_occurred_at > now() + interval '10 minutes' then
    raise exception 'invalid_occurred_at' using errcode = '22023', hint = 'Olay zamanı zorunludur ve gelecekte olamaz.';
  end if;
  if p_payload_sha256 is not null and p_payload_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_payload_sha256' using errcode = '22023';
  end if;
  if p_amount is not null and (p_amount < 0 or p_amount > 9999999999.99 or p_amount <> round(p_amount, 2)) then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  if p_kind = 'payment_succeeded' and (p_period_end is null or p_period_end > now() + interval '400 days') then
    raise exception 'invalid_period_end' using errcode = '22023', hint = 'Başarılı ödemede dönem sonu zorunludur ve en çok 400 gün ileride olabilir.';
  end if;

  -- Kurum: sağlayıcı olayında YALNIZ bizim eşlememizden; elle olayda (manual) açık kurum kimliğinden
  if p_subscription_ref is not null then
    select s.organization_id into v_org
      from public.subscriptions s
     where s.billing_provider = p_provider and s.provider_subscription_ref = p_subscription_ref;
    if v_org is null then
      insert into public.payment_unmatched_events (provider, provider_event_id, kind, occurred_at, payload_sha256, subscription_ref_sha256)
      values (p_provider, p_event_id, p_kind, p_occurred_at, p_payload_sha256, encode(sha256(convert_to(p_subscription_ref, 'UTF8')), 'hex'))
      on conflict (provider, provider_event_id) do update
        set attempts = public.payment_unmatched_events.attempts + 1, last_seen_at = now();
      perform public.log_security_event(null, 'subscription.payment_unmatched', (select auth.uid()), 'subscription', null, null,
        jsonb_build_object('provider', p_provider, 'kind', p_kind, 'event_id_sha256', encode(sha256(convert_to(p_event_id, 'UTF8')), 'hex')), null);
      return 'unknown_subscription';
    end if;
    if p_org is not null and p_org <> v_org then
      raise exception 'org_mismatch' using errcode = '42501';
    end if;
  elsif p_provider = 'manual' and p_org is not null then
    if not exists (select 1 from public.organizations o where o.id = p_org) then
      raise exception 'not_found' using errcode = 'P0001';
    end if;
    v_org := p_org;
  else
    raise exception 'subscription_ref_required' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('payment:' || v_org::text, 0));

  if p_subscription_ref is not null then
    select s.id, s.status, s.renewal_at, s.cancelled_at into v_sub
      from public.subscriptions s
     where s.billing_provider = p_provider and s.provider_subscription_ref = p_subscription_ref
     for update;
  else
    select s.id, s.status, s.renewal_at, s.cancelled_at into v_sub
      from public.subscriptions s
     where s.organization_id = v_org
     order by (s.status in ('trialing', 'active', 'past_due')) desc, s.started_at desc, s.created_at desc
     limit 1
     for update;
  end if;

  -- Sıra: bu olaydan önce kaydedilmiş son başarılı / başarısız ödemenin zamanı (eski satırda kayıt zamanı)
  if v_sub.id is not null then
    select max(coalesce(e.occurred_at, e.created_at)) filter (where e.status = 'succeeded'),
           max(coalesce(e.occurred_at, e.created_at)) filter (where e.status = 'failed')
      into v_last_ok, v_last_fail
      from public.subscription_payment_events e
     where e.subscription_id = v_sub.id;
  end if;

  v_status := case p_kind
    when 'payment_succeeded' then 'succeeded'::public.payment_event_status
    when 'payment_failed' then 'failed'::public.payment_event_status
    when 'payment_pending' then 'pending'::public.payment_event_status
    else 'cancelled'::public.payment_event_status
  end;

  insert into public.subscription_payment_events (organization_id, subscription_id, provider, provider_event_id, status, kind, occurred_at,
                                                  period_end, amount, currency, payload_sha256, created_by)
  values (v_org, v_sub.id, p_provider, p_event_id, v_status, p_kind, p_occurred_at, p_period_end, p_amount, p_currency, p_payload_sha256,
          (select auth.uid()))
  on conflict (provider, provider_event_id) do nothing
  returning id into v_event;

  if v_event is null then
    return 'duplicate';
  end if;

  -- Daha önce eşleşmeden gelmiş aynı olay artık eşlendi: kayıt çözüldü
  update public.payment_unmatched_events set resolved_at = now()
   where provider = p_provider and provider_event_id = p_event_id and resolved_at is null;

  v_result := 'recorded';
  if v_sub.id is null then
    v_result := 'no_subscription';
  elsif p_kind = 'payment_succeeded' then
    if v_sub.status not in ('trialing', 'active', 'past_due') then
      v_result := 'inactive_subscription';
    elsif p_period_end <= now() or (v_sub.renewal_at is not null and p_period_end <= v_sub.renewal_at) then
      v_result := 'no_extension';
    else
      -- Daha yeni bir başarısız ödeme varsa gecikme sürer; daha yeni iptal bildirimi korunur
      update public.subscriptions
         set status = case when v_sub.status = 'past_due' and v_last_fail is not null and v_last_fail > p_occurred_at
                           then 'past_due'::public.subscription_status else 'active'::public.subscription_status end,
             renewal_at = p_period_end,
             cancelled_at = case when v_sub.cancelled_at is not null and v_sub.cancelled_at > p_occurred_at then v_sub.cancelled_at end
       where id = v_sub.id;
      v_result := 'applied';
    end if;
  elsif p_kind = 'payment_failed' then
    if v_last_ok is not null and p_occurred_at <= v_last_ok then
      v_result := 'stale';  -- sırasız eski başarısızlık: son başarılı ödemeden önce olmuş
    elsif v_sub.status = 'active' and v_sub.renewal_at is not null then
      -- Süresiz aktif (dönem sonu yok) başarısız olayla gecikmeye düşmez (L ile aynı kural)
      update public.subscriptions set status = 'past_due' where id = v_sub.id;
      v_result := 'past_due';
    end if;
  elsif p_kind = 'subscription_cancelled' then
    if v_sub.status not in ('trialing', 'active', 'past_due') then
      v_result := 'inactive_subscription';
    elsif v_last_ok is not null and p_occurred_at < v_last_ok then
      v_result := 'stale';
    elsif v_sub.cancelled_at is null or v_sub.cancelled_at > p_occurred_at then
      update public.subscriptions set cancelled_at = p_occurred_at where id = v_sub.id;
      v_result := 'cancel_scheduled';
    end if;
  end if;
  -- payment_pending ve refund: yalnız kayıt (iadede hak otomatik kesilmez — sahip kararı)

  if v_result in ('applied', 'past_due', 'cancel_scheduled') then
    update public.subscription_payment_events set applied = true where id = v_event;
  end if;

  perform public.log_security_event(v_org, 'subscription.payment_event', (select auth.uid()), 'subscription', v_sub.id::text, null,
    jsonb_build_object('provider', p_provider, 'kind', p_kind, 'result', v_result, 'period_end', p_period_end), null);
  return v_result;
end;
$$;

revoke all on function public.platform_apply_payment_event(text, text, public.payment_event_kind, timestamptz, text, uuid, timestamptz, numeric, public.currency_code, text) from public, anon, authenticated;
grant execute on function public.platform_apply_payment_event(text, text, public.payment_event_kind, timestamptz, text, uuid, timestamptz, numeric, public.currency_code, text) to authenticated, service_role;

notify pgrst, 'reload schema';
