-- =============================================================================
-- Abonelik dönemi: elle plan atamada süresiz tam hak açılmaz; ödeme olayları yalnız faturalama yetkilisine görünür (ST)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya uygulanmaz. Yayına sahibin yazılı onayı ve
-- supabase/ops/subscription_term/ betikleriyle alınır. Ön koşul: L (20261207000001_subscription_entitlements.sql) canlıda.
--
-- Bulgu 1 (konsol, öncelikli): platform_set_org_plan "Aktif" atamada renewal_at YAZMIYORDU. org_entitlement_core dönem sonu ve
--   iptal bildirimi olmayan aktif aboneliği "süresiz tam hak" (active_open_ended) sayar; konsoldan elle "Aktif" yapılan her ofis
--   ödeme alınmadan süresiz tam hak kazanıyordu.
--   Şimdi: platform_set_org_plan(p_org, p_plan, p_status, p_renewal_at) — "Aktif" için dönem sonu yazılır: verilmezse varsayılan
--   1 ay (eski 3 parametreli çağrı da süresiz abonelik açamaz). Verilen dönem sonu şimdiden ileri ve en çok 400 gün sonra
--   olmalıdır (platform_record_payment_event ile aynı üst sınır). Deneme (14 gün) ve ödeme gecikmesi davranışı aynıdır; bu
--   durumlarda dönem sonu verilemez. Denetim kaydı yazılır (subscription.plan_set).
--   MEVCUT VERİ DEĞİŞMEZ: süresiz aktif abonelikler (ör. Elvankent) olduğu gibi kalır; konsol bunları uyarıyla listeler, dönem
--   ataması süper yöneticinin elle kararıdır.
-- Bulgu 2: subscription_payment_events okuma politikası settings.manage'e bağlıydı (yönetici de görüyordu); billing.manage
--   yalnız sahipte. Şimdi: iki adımlı doğrulanmış süper yönetici (is_super_admin() VE session_aal() = 'aal2') + billing.manage.
--   Abonelik satırının kendisi (subscriptions) değişmez.
-- İnceleme O-1: platform_set_org_plan ödemesiz en çok 400 günlük tam hak açabildiği için (P6 platform_extend_subscription ile
--   aynı etki) yalnız aal2 oturumdaki süper yöneticiye açıktır; MFA zorunluluğu bayrağı (require_platform_admin_mfa) kapalı
--   olsa bile aal1 oturum 42501 (forbidden) alır ve hiçbir satır yazılmaz. Okuma politikasının süper yönetici dalı da aal2 ister
--   (P6 ödeme politikalarıyla aynı biçim).
-- İnceleme D-1: platform_set_org_plan, ödeme olaylarının (platform_record_payment_event, P6 platform_apply_payment_event) aldığı
--   danışma kilidini alır: pg_advisory_xact_lock(hashtextextended('payment:' || kurum, 0)). Eşzamanlı ödeme olayı ile plan
--   ataması sırayla işlenir; ödenen dönem kaybolmaz.
--
-- İnceleme D-2: platform_open_ended_orgs() — süresiz aktif aboneliği olan kurumlar (Aktif, dönem sonu yok, iptal bildirimi yok;
--   org_entitlement_core ile aynı tanım), ofis durumundan bağımsız (askıdakiler dahil). Yalnız süper yönetici; salt okunur,
--   konsol uyarı listesi içindir (platform_organizations iptal bildirimini döndürmez).
--
-- Değişmeyenler: platform_record_payment_event, org_entitlement_core, enforce_subscription_policy / enforce_subscription_limits /
-- enforce_feature_matrix bayrakları, plan ve abonelik verisi. Tekrar çalıştırılabilir.
--
-- GERİ DÖNÜŞ: (05_rollback.sql — girilmiş dönem sonları kalır; eski fonksiyon ve politika birebir geri kurulur)
--   drop function if exists public.platform_set_org_plan(uuid, text, public.subscription_status, timestamptz);
--   drop policy if exists subscription_payment_events_read on public.subscription_payment_events;
--   drop function if exists public.platform_open_ended_orgs();
-- =============================================================================

drop function if exists public.platform_set_org_plan(uuid, text, public.subscription_status);

create or replace function public.platform_set_org_plan(
  p_org uuid,
  p_plan text,
  p_status public.subscription_status default 'active',
  p_renewal_at timestamptz default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_renewal timestamptz;
  v_sub uuid;
begin
  -- Ödemesiz tam hak açar: yalnız iki adımlı doğrulanmış (aal2) süper yönetici (MFA bayrağı kapalı olsa bile)
  if not (coalesce((select public.is_super_admin()), false) and (select public.session_aal()) = 'aal2') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- Ödeme olaylarıyla aynı kurum kilidi: eşzamanlı olay ve atama sırayla işlenir
  perform pg_advisory_xact_lock(hashtextextended('payment:' || p_org::text, 0));
  if not exists (select 1 from public.plans where id = p_plan) then
    raise exception 'invalid_plan' using errcode = 'P0001';
  end if;
  if p_status = 'active' then
    -- Dönem sonu olmayan aktif abonelik süresiz tam haktır: elle atamada hiçbir zaman açılmaz
    v_renewal := coalesce(p_renewal_at, now() + interval '1 month');
    if v_renewal <= now() or v_renewal > now() + interval '400 days' then
      raise exception 'invalid_renewal_at' using errcode = 'P0001',
        hint = 'Dönem sonu bugünden sonra ve en çok 400 gün ileride olmalıdır.';
    end if;
  elsif p_renewal_at is not null then
    raise exception 'invalid_renewal_at' using errcode = 'P0001',
      hint = 'Dönem sonu yalnız "Aktif" abonelikte verilir.';
  end if;
  update public.subscriptions set status = 'cancelled', cancelled_at = now()
   where organization_id = p_org and status in ('trialing', 'active', 'past_due');
  insert into public.subscriptions (organization_id, plan_id, status, started_at, trial_ends_at, renewal_at)
  values (p_org, p_plan, p_status, now(), case when p_status = 'trialing' then now() + interval '14 days' end, v_renewal)
  returning id into v_sub;
  perform public.log_security_event(p_org, 'subscription.plan_set', (select auth.uid()), 'subscription', v_sub::text, null,
    jsonb_build_object('plan', p_plan, 'status', p_status, 'renewal_at', v_renewal), null);
end;
$$;
revoke all on function public.platform_set_org_plan(uuid, text, public.subscription_status, timestamptz) from public, anon, service_role;
grant execute on function public.platform_set_org_plan(uuid, text, public.subscription_status, timestamptz) to authenticated;

drop policy if exists subscription_payment_events_read on public.subscription_payment_events;
create policy subscription_payment_events_read on public.subscription_payment_events
  for select to authenticated
  using (((select public.is_super_admin()) and (select public.session_aal()) = 'aal2') or organization_id in (select public.user_org_ids('billing.manage')));

create or replace function public.platform_open_ended_orgs()
returns setof uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_super_admin();
  return query
    select s.organization_id from public.subscriptions s
     where s.status = 'active' and s.renewal_at is null and s.cancelled_at is null;
end;
$$;
revoke all on function public.platform_open_ended_orgs() from public, anon, service_role;
grant execute on function public.platform_open_ended_orgs() to authenticated;

notify pgrst, 'reload schema';
