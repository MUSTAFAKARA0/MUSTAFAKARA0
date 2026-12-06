-- =============================================================================
-- P1-C · Sunucu tarafında abonelik ve paket hakları (L)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya uygulanmaz. Yayına sahibin yazılı onayı ve
-- supabase/ops/subscription_entitlements/ betikleriyle alınır. Başka bekleyen dosyaya bağlı değildir.
--
-- Onaylı politika (sahip, 06.12.2026 "P0 Kabulü ve P1 Geliştirme Onayı" §B P1-C):
--   * Aktif abonelik: tüm paket hakları.
--   * Ücretsiz deneme bitişi: ek süre YOK; panel kısıtlı (yeni ilan, kullanıcı, medya, CRM kaydı yok); ziyaretçi sitesi en fazla
--     30 gün açık; 31. günden itibaren askı.
--   * Ücretli abonelik bitişi: 1–7. gün tam kullanım + yenileme uyarısı; 8–30. gün kısıtlı panel, site açık; 31. gün site askıda.
--   * Ödeme gecikmesi: ödenmiş dönem (renewal_at) bitmeden haklar kesilmez; dönem bitince yukarıdaki tolerans işler.
--   * Ödeme olayları (bekleyen / başarısız / iptal / başarılı) ayrı tutulur; aynı olay tekrar gelirse abonelik bir kez uzar.
--   * Bilinmeyen / geçersiz durum sınırsız hak VERMEZ (kısıtlı). Otomatik veri silme YOK. Dışa aktarma, ilanı yayından
--     kaldırma ve kişisel veri silme korunur (yalnız YENİ kayıt ve yayına alma engellenir). Kısıtlı ofiste herkese açık talep ve
--     randevu formları kapanır. Yenilemede haklar kendiliğinden döner (durum her sorguda hesaplanır, saklanmaz).
--   * Süreler yapılandırma: platform_settings.paid_grace_days (7), site_suspend_after_days (30).
--   * Paket özelliği: CRM'i olmayan planda randevu ve seçki kaydı oluşturulamaz (uygulamadaki requireFeature ile aynı). Müşteri
--     kaydı sınırlanmaz: herkese açık talep formu (submit_lead) her planda talep için müşteri kaydı açar.
--   * Talep geçmişi (lead_activities) sınırlanmaz: durum değişikliği ve silme gibi izinli işlemler otomatik geçmiş satırı yazar;
--     bunları engellemek silme/yayından kaldırmayı bozardı.
--
-- DEVREYE ALMA: platform_settings.enforce_subscription_policy (varsayılan FALSE). Bayrak kapalıyken davranış öncekiyle
-- birebir aynıdır (yalnız aşama hesaplanır ve panelde gösterilebilir). Sahip, 04'teki ofis aşama listesini görüp onaylayınca
-- SQL Editor'de açar. Elvankent (active, dönem sonu yok) "tam hak"tır; kazanılmış hakları değişmez.
--
-- Ön koşul (canlıda var olmalı; 01 denetler): J (tenant_hardening, get_public_collection gövdesi) ve C (media_storage_slots:
-- medya satırı olmadan Storage'a yükleme yuvası açılmaz → kısıtlı ofis medya yükleyemez). Herkese açık medya kovası adresle
-- okunur: askıdaki ofisin daha önce paylaşılmış görsel adresleri açık kalır (kişisel veri değil; silme yok kuralı).
-- Kısıtlamaya girmeyen içerik: blog yazısı, sayfa, bölge sayfası, yönlendirme (sahip listesinde yok).
-- Ziyaretçi sitesi tarafı uygulamada 5 dakikaya kadar önbellekten gelir (veritabanı her an doğru).
--
-- Tekrar çalıştırılabilir. Mevcut veriyi değiştirmez.
--
-- GERİ DÖNÜŞ: (05_rollback.sql)
--   active_org_ids(): M/20260926000002_v2_tenancy.sql tanımı yeniden uygulanır.
--   get_public_collection(text): J (20261124000001_tenant_hardening.sql) gövdesi yeniden uygulanır.
--   drop trigger if exists aa0_entitlement_guard on public.properties;  (aynı ad: organization_members, media_assets, leads,
--     customers, appointments, collections, collection_items)
--   drop function if exists public.platform_record_payment_event(uuid, text, text, public.payment_event_status, timestamptz, numeric, public.currency_code);
--   drop function if exists public.public_site_state(uuid);
--   drop function if exists public.org_entitlement(uuid);
--   drop function if exists public.entitlement_write_guard();
--   drop function if exists public.org_entitlement_core(uuid);
--   drop table if exists public.subscription_payment_events;
--   drop type if exists public.payment_event_status;
--   alter table public.platform_settings drop column if exists enforce_subscription_policy;
--   alter table public.platform_settings drop column if exists paid_grace_days;
--   alter table public.platform_settings drop column if exists site_suspend_after_days;
-- =============================================================================

alter table public.platform_settings
  add column if not exists enforce_subscription_policy boolean not null default false,
  add column if not exists paid_grace_days smallint not null default 7 check (paid_grace_days between 0 and 60),
  add column if not exists site_suspend_after_days smallint not null default 30 check (site_suspend_after_days between 7 and 365);

do $gun$
begin
  alter table public.platform_settings add constraint platform_settings_entitlement_days_check
    check (paid_grace_days < site_suspend_after_days);
exception when duplicate_object then null;
end
$gun$;

comment on column public.platform_settings.enforce_subscription_policy is
  'P1-C: true iken abonelik aşaması (org_entitlement_core) yeni kayıtları, yayına almayı ve ziyaretçi sitesini sınırlar.';

do $tip$
begin
  create type public.payment_event_status as enum ('pending', 'failed', 'cancelled', 'succeeded');
exception when duplicate_object then null;
end
$tip$;

create table if not exists public.subscription_payment_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  subscription_id uuid references public.subscriptions (id) on delete set null,
  provider text not null check (provider ~ '^[a-z][a-z0-9_]{1,30}$'),
  provider_event_id text not null check (char_length(provider_event_id) between 1 and 200),
  status public.payment_event_status not null,
  period_end timestamptz,
  amount numeric(12, 2) check (amount is null or amount >= 0),
  currency public.currency_code,
  applied boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint subscription_payment_events_provider_event_key unique (provider, provider_event_id)
);

create index if not exists subscription_payment_events_org_idx on public.subscription_payment_events (organization_id, created_at desc);
create index if not exists subscription_payment_events_sub_idx on public.subscription_payment_events (subscription_id);
create index if not exists subscription_payment_events_created_by_idx on public.subscription_payment_events (created_by);

alter table public.subscription_payment_events enable row level security;
revoke all on public.subscription_payment_events from anon, authenticated;
grant select on public.subscription_payment_events to authenticated;

drop policy if exists subscription_payment_events_read on public.subscription_payment_events;
create policy subscription_payment_events_read on public.subscription_payment_events
  for select to authenticated
  using ((select public.is_super_admin()) or organization_id in (select public.user_org_ids('settings.manage')));

-- Aşama hesabı (iç fonksiyon; yetki denetimi yok, istemciye kapalı). Sonuç saklanmaz: yenileme anında etkilidir.
create or replace function public.org_entitlement_core(p_org uuid)
returns table (
  phase text,
  reason text,
  anchor timestamptz,
  days_over integer,
  enforced boolean,
  can_write boolean,
  site_open boolean,
  can_crm boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_sub record;
  v_enforced boolean;
  v_grace integer;
  v_suspend integer;
  v_crm boolean;
  v_rule text;
begin
  select coalesce(ps.enforce_subscription_policy, false), coalesce(ps.paid_grace_days, 7), coalesce(ps.site_suspend_after_days, 30)
    into v_enforced, v_grace, v_suspend
    from public.platform_settings ps where ps.id;
  v_enforced := coalesce(v_enforced, false);
  v_grace := coalesce(v_grace, 7);
  v_suspend := coalesce(v_suspend, 30);

  -- Güncel satır (trialing/active/past_due; tekil dizin en fazla bir tane garanti eder), yoksa en son satır
  select s.status, s.trial_ends_at, s.renewal_at, s.cancelled_at, s.updated_at, s.plan_id
    into v_sub
    from public.subscriptions s
   where s.organization_id = p_org
   order by (s.status in ('trialing', 'active', 'past_due')) desc, s.started_at desc, s.created_at desc
   limit 1;

  enforced := v_enforced;
  if not found then
    phase := 'restricted'; reason := 'no_subscription'; anchor := null; days_over := null; v_crm := false;
  else
    select coalesce(pl.crm_enabled, false) into v_crm from public.plans pl where pl.id = v_sub.plan_id;
    v_crm := coalesce(v_crm, false);
    if v_sub.status = 'trialing' then
      anchor := v_sub.trial_ends_at; v_rule := 'trial';
      reason := case when anchor is null then 'invalid_trial' else 'trial' end;
    elsif v_sub.status in ('active', 'past_due', 'cancelled') then
      -- Ödenmiş dönemin sonu. Dönem sonu olmayan, iptal bildirimi olmayan active = süresiz (elle/eski: ör. Elvankent)
      if v_sub.status = 'active' and v_sub.renewal_at is null and v_sub.cancelled_at is null then
        phase := 'full'; reason := 'active_open_ended'; anchor := null; days_over := null;
      else
        anchor := coalesce(v_sub.renewal_at, v_sub.cancelled_at, v_sub.updated_at); v_rule := 'paid';
        reason := v_sub.status::text;
      end if;
    elsif v_sub.status = 'expired' then
      if v_sub.renewal_at is not null then anchor := v_sub.renewal_at; v_rule := 'paid'; reason := 'expired';
      elsif v_sub.trial_ends_at is not null then anchor := v_sub.trial_ends_at; v_rule := 'trial'; reason := 'trial_expired';
      else anchor := v_sub.updated_at; v_rule := 'trial'; reason := 'expired_without_dates';
      end if;
    else
      phase := 'restricted'; reason := 'unknown_status'; anchor := null; days_over := null;
    end if;

    if phase is null then
      if anchor is null then
        phase := 'restricted'; days_over := null;  -- geçersiz: sınırsız hak yok
      elsif anchor > now() and v_sub.status = 'expired' then
        phase := 'restricted'; days_over := 0;  -- süresi bitmiş satır ileri tarihle tam hak almaz
      elsif anchor > now() then
        phase := 'full'; days_over := 0;
      else
        days_over := floor(extract(epoch from (now() - anchor)) / 86400)::integer + 1;
        if v_rule = 'paid' and days_over <= v_grace then phase := 'grace';
        elsif days_over <= v_suspend then phase := 'restricted';
        else phase := 'suspended';
        end if;
      end if;
    end if;
  end if;

  can_write := not v_enforced or phase in ('full', 'grace');
  site_open := not v_enforced or phase <> 'suspended';
  can_crm := not v_enforced or (phase in ('full', 'grace') and v_crm);
  return next;
end;
$$;

revoke all on function public.org_entitlement_core(uuid) from public, anon, authenticated;

-- Panel / konsol: kurumun üyesi ya da süper admin okur
create or replace function public.org_entitlement(p_org uuid)
returns table (
  phase text,
  reason text,
  anchor timestamptz,
  days_over integer,
  enforced boolean,
  can_write boolean,
  site_open boolean,
  can_crm boolean,
  paid_grace_days integer,
  site_suspend_after_days integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not ((select public.is_super_admin()) or p_org in (select public.member_org_ids())) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select e.phase, e.reason, e.anchor, e.days_over, e.enforced, e.can_write, e.site_open, e.can_crm,
           coalesce((select ps.paid_grace_days::integer from public.platform_settings ps where ps.id), 7),
           coalesce((select ps.site_suspend_after_days::integer from public.platform_settings ps where ps.id), 30)
      from public.org_entitlement_core(p_org) e;
end;
$$;

revoke all on function public.org_entitlement(uuid) from public, anon;
grant execute on function public.org_entitlement(uuid) to authenticated;

-- Ziyaretçi sitesi: yalnız etkin durum ('open' | 'restricted' = formlar kapalı | 'suspended'); ayrıntı sızmaz
create or replace function public.public_site_state(p_org uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case when not e.site_open then 'suspended' when not e.can_write then 'restricted' else 'open' end
    from public.organizations o
    cross join lateral public.org_entitlement_core(o.id) e
   where o.id = p_org and o.status = 'active';
$$;

revoke all on function public.public_site_state(uuid) from public;
grant execute on function public.public_site_state(uuid) to anon, authenticated;

-- Yazma koruması: yeni kayıt, yayına alma, üye etkinleştirme
create or replace function public.entitlement_write_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  e record;
begin
  -- Bayrak kapalıyken aşama hesaplanmaz (maliyet yok, davranış aynı)
  if not coalesce((select ps.enforce_subscription_policy from public.platform_settings ps where ps.id), false) then
    return new;
  end if;
  select * into e from public.org_entitlement_core(new.organization_id);
  if tg_op = 'UPDATE' then
    -- Çöp kutusundan geri yükleme = yeni kayıt (ilan, müşteri, talep)
    if (to_jsonb(old) ->> 'deleted_at') is not null and (to_jsonb(new) ->> 'deleted_at') is null and not e.can_write then
      raise exception 'subscription_restricted' using errcode = 'P0001',
        hint = 'Abonelik kısıtlı: silinmiş kayıt geri yüklenemez.';
    end if;
    if tg_table_name = 'properties' then
      if new.status = 'published' and old.status is distinct from 'published' and not e.can_write then
        raise exception 'subscription_restricted' using errcode = 'P0001',
          hint = 'Abonelik kısıtlı: ilan yayına alınamaz. Yayından kaldırma, düzenleme ve dışa aktarma açıktır.';
      end if;
    elsif tg_table_name = 'organization_members' then
      if new.status = 'active' and old.status is distinct from 'active' and not e.can_write then
        raise exception 'subscription_restricted' using errcode = 'P0001',
          hint = 'Abonelik kısıtlı: üye etkinleştirilemez.';
      end if;
    end if;
    return new;
  end if;
  if not e.can_write then
    raise exception 'subscription_restricted' using errcode = 'P0001',
      hint = 'Abonelik kısıtlı: yeni kayıt oluşturulamaz. Görüntüleme, dışa aktarma ve silme açıktır.';
  end if;
  if tg_table_name in ('appointments', 'collections', 'collection_items') and not e.can_crm then
    raise exception 'plan_feature_crm' using errcode = 'P0001', hint = 'Bu kayıt türü planınızda (CRM) bulunmuyor.';
  end if;
  return new;
end;
$$;

revoke all on function public.entitlement_write_guard() from public, anon, authenticated;

drop trigger if exists aa0_entitlement_guard on public.properties;
create trigger aa0_entitlement_guard before insert or update of status, deleted_at on public.properties
  for each row execute function public.entitlement_write_guard();
drop trigger if exists aa0_entitlement_guard on public.organization_members;
create trigger aa0_entitlement_guard before insert or update of status on public.organization_members
  for each row execute function public.entitlement_write_guard();
drop trigger if exists aa0_entitlement_guard on public.media_assets;
create trigger aa0_entitlement_guard before insert on public.media_assets
  for each row execute function public.entitlement_write_guard();
drop trigger if exists aa0_entitlement_guard on public.leads;
create trigger aa0_entitlement_guard before insert or update of deleted_at on public.leads
  for each row execute function public.entitlement_write_guard();
drop trigger if exists aa0_entitlement_guard on public.customers;
create trigger aa0_entitlement_guard before insert or update of deleted_at on public.customers
  for each row execute function public.entitlement_write_guard();
drop trigger if exists aa0_entitlement_guard on public.appointments;
create trigger aa0_entitlement_guard before insert on public.appointments
  for each row execute function public.entitlement_write_guard();
drop trigger if exists aa0_entitlement_guard on public.collections;
create trigger aa0_entitlement_guard before insert on public.collections
  for each row execute function public.entitlement_write_guard();
drop trigger if exists aa0_entitlement_guard on public.collection_items;
create trigger aa0_entitlement_guard before insert on public.collection_items
  for each row execute function public.entitlement_write_guard();

-- Ziyaretçi verisi: askıdaki kurum herkese açık okumalardan düşer (bayrak kapalıyken site_open her zaman true)
create or replace function public.active_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select o.id from public.organizations o
   where o.status = 'active'
     and case
           when coalesce((select ps.enforce_subscription_policy from public.platform_settings ps where ps.id), false)
             then coalesce((select e.site_open from public.org_entitlement_core(o.id) e), false)
           else true
         end;
$$;

-- Paylaşılan seçki bağlantısı (Akıllı Sunum): askıdaki ofisin seçkisi açılmaz (J gövdesi + abonelik koşulu)
create or replace function public.get_public_collection(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_col public.collections;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{32,64}$' then
    return jsonb_build_object('status', 'not_found');
  end if;

  select c.* into v_col
    from public.collections c
    join public.organizations o on o.id = c.organization_id and o.status = 'active'
   where c.token = p_token
     and c.organization_id in (select public.active_org_ids());

  if v_col.id is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_col.revoked_at is not null then
    return jsonb_build_object('status', 'revoked', 'organization_id', v_col.organization_id);
  end if;
  if v_col.expires_at is not null and v_col.expires_at < now() then
    return jsonb_build_object('status', 'expired', 'organization_id', v_col.organization_id);
  end if;

  update public.collections set view_count = view_count + 1, last_viewed_at = now() where id = v_col.id;

  return jsonb_build_object(
    'status', 'ok',
    'organization_id', v_col.organization_id,
    'title', v_col.title,
    'message', v_col.message,
    'created_at', v_col.created_at,
    'expires_at', v_col.expires_at,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('property_id', i.property_id, 'note', i.note) order by i.sort_order, i.created_at)
        from public.collection_items i
        join public.properties p on p.id = i.property_id and p.organization_id = v_col.organization_id
       where i.collection_id = v_col.id
         and p.status in ('published', 'sold', 'rented') and p.deleted_at is null
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.get_public_collection(text) from public;
grant execute on function public.get_public_collection(text) to anon, authenticated;

-- Ödeme olayı: tekil (sağlayıcı, olay kimliği); aynı olay ikinci kez gelirse hiçbir şey değişmez ('duplicate').
-- Yalnız 'succeeded' ve yeni dönem sonu mevcut dönemden ileri ise abonelik uzar (bir kez). 'failed' güncel aktif aboneliği
-- 'past_due' yapar; haklar ödenmiş dönem sonuna kadar sürer. 'pending' ve 'cancelled' yalnız kaydedilir.
create or replace function public.platform_record_payment_event(
  p_org uuid,
  p_provider text,
  p_event_id text,
  p_status public.payment_event_status,
  p_period_end timestamptz default null,
  p_amount numeric default null,
  p_currency public.currency_code default null
)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_sub record;
  v_event uuid;
  v_result text;
begin
  if not ((select auth.role()) = 'service_role' or (select public.is_super_admin())) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_status = 'succeeded' and (p_period_end is null or p_period_end <= now() or p_period_end > now() + interval '400 days') then
    raise exception 'invalid_period_end' using errcode = 'P0001', hint = 'Başarılı ödemede dönem sonu bugünden sonra ve en çok 400 gün ileride olmalıdır.';
  end if;
  if not exists (select 1 from public.organizations o where o.id = p_org) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;

  -- Aynı kurumun eşzamanlı olayları sırayla işlenir
  perform pg_advisory_xact_lock(hashtextextended('payment:' || p_org::text, 0));

  select s.id, s.plan_id, s.status, s.renewal_at into v_sub
    from public.subscriptions s
   where s.organization_id = p_org
   order by (s.status in ('trialing', 'active', 'past_due')) desc, s.started_at desc, s.created_at desc
   limit 1
   for update;

  insert into public.subscription_payment_events (organization_id, subscription_id, provider, provider_event_id, status, period_end, amount, currency, created_by)
  values (p_org, v_sub.id, p_provider, p_event_id, p_status, p_period_end, p_amount, p_currency, (select auth.uid()))
  on conflict (provider, provider_event_id) do nothing
  returning id into v_event;

  if v_event is null then
    return 'duplicate';
  end if;

  v_result := 'recorded';
  if p_status = 'succeeded' then
    if v_sub.id is not null and v_sub.status in ('trialing', 'active', 'past_due') then
      if v_sub.renewal_at is null or p_period_end > v_sub.renewal_at then
        update public.subscriptions set status = 'active', renewal_at = p_period_end, cancelled_at = null where id = v_sub.id;
        v_result := 'applied';
      else
        v_result := 'no_extension';
      end if;
    elsif v_sub.id is not null then
      -- Süresi bitmiş/iptal edilmiş abonelik: aynı planla yeni dönem (veri silinmez, haklar kendiliğinden döner)
      insert into public.subscriptions (organization_id, plan_id, status, started_at, renewal_at)
      values (p_org, v_sub.plan_id, 'active', now(), p_period_end);
      v_result := 'renewed';
    else
      v_result := 'no_subscription';
    end if;
    if v_result in ('applied', 'renewed') then
      update public.subscription_payment_events set applied = true where id = v_event;
    end if;
  elsif p_status = 'failed' and v_sub.id is not null and v_sub.status = 'active' and v_sub.renewal_at is not null then
    -- Süresiz aktif (dönem sonu yok, ör. Elvankent) başarısız olayla gecikmeye düşmez: yalnız kaydedilir
    update public.subscriptions set status = 'past_due' where id = v_sub.id;
    v_result := 'past_due';
  end if;

  perform public.log_security_event(p_org, 'subscription.payment_event', (select auth.uid()), 'subscription', v_sub.id::text, null,
    jsonb_build_object('provider', p_provider, 'status', p_status, 'result', v_result, 'period_end', p_period_end), null);
  return v_result;
end;
$$;

revoke all on function public.platform_record_payment_event(uuid, text, text, public.payment_event_status, timestamptz, numeric, public.currency_code) from public, anon;
grant execute on function public.platform_record_payment_event(uuid, text, text, public.payment_event_status, timestamptz, numeric, public.currency_code) to authenticated, service_role;

notify pgrst, 'reload schema';
