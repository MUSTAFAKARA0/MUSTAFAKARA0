-- =============================================================================
-- Abonelik dönemi: elle plan atamada süresiz tam hak yok; ödeme olayları yalnız faturalama yetkilisine — 3/5 UYGULAMA: supabase/pending/20270524000001_subscription_term.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Bir fonksiyon (imza: + p_renewal_at) ve bir okuma politikası değişir; abonelik ve ödeme verisi DEĞİŞMEZ.
-- Süresiz aktif abonelikler (ör. Elvankent) olduğu gibi kalır. Bayraklar (enforce_*) değişmez.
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
  if not (to_regclass('public.subscription_payment_events') is not null and to_regprocedure('public.org_entitlement_core(uuid)') is not null and to_regprocedure('public.assert_super_admin()') is not null and to_regprocedure('public.is_super_admin()') is not null and to_regprocedure('public.session_aal()') is not null and to_regprocedure('public.user_org_ids(text)') is not null and to_regprocedure('public.log_security_event(uuid,text,uuid,text,text,text,jsonb,text)') is not null and to_regclass('public.role_permissions') is not null) then
    raise exception 'DUR: ön koşul eksik — önce subscription_entitlements runbook''u (L)';
  end if;
  if not ((to_regprocedure('public.platform_open_ended_orgs()') is null and to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status)') is not null and to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status,timestamp with time zone)') is null and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status)')), 'yok') = '31850384ebd43c2c946a0fc4d48bb274' and (has_function_privilege('authenticated', to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status)'), 'execute') and has_function_privilege('service_role', to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status)'), 'execute') and not has_function_privilege('anon', to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status)'), 'execute')) and (coalesce((select pg_get_expr(pol.polqual, pol.polrelid) from pg_policy pol where pol.polname = 'subscription_payment_events_read' and pol.polrelid = to_regclass('public.subscription_payment_events') and pol.polcmd = 'r' and pol.polpermissive and pol.polroles = array[to_regrole('authenticated')]::oid[]), 'yok') like '%is_super_admin()%' and coalesce((select pg_get_expr(pol.polqual, pol.polrelid) from pg_policy pol where pol.polname = 'subscription_payment_events_read' and pol.polrelid = to_regclass('public.subscription_payment_events') and pol.polcmd = 'r' and pol.polpermissive and pol.polroles = array[to_regrole('authenticated')]::oid[]), 'yok') like '%user_org_ids(''settings.manage''::text)%' and coalesce((select pg_get_expr(pol.polqual, pol.polrelid) from pg_policy pol where pol.polname = 'subscription_payment_events_read' and pol.polrelid = to_regclass('public.subscription_payment_events') and pol.polcmd = 'r' and pol.polpermissive and pol.polroles = array[to_regrole('authenticated')]::oid[]), 'yok') not like '%billing.manage%')) or (to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status,timestamp with time zone)') is not null and to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status)') is null and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status,timestamp with time zone)')), 'yok') = '5e3a66bbdfcb6d8d3f66732d36efd156' and (has_function_privilege('authenticated', to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status,timestamp with time zone)'), 'execute') and not has_function_privilege('anon', to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status,timestamp with time zone)'), 'execute') and not has_function_privilege('service_role', to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status,timestamp with time zone)'), 'execute')) and (coalesce((select pg_get_expr(pol.polqual, pol.polrelid) from pg_policy pol where pol.polname = 'subscription_payment_events_read' and pol.polrelid = to_regclass('public.subscription_payment_events') and pol.polcmd = 'r' and pol.polpermissive and pol.polroles = array[to_regrole('authenticated')]::oid[]), 'yok') = '((( SELECT is_super_admin() AS is_super_admin) AND (( SELECT session_aal() AS session_aal) = ''aal2''::text)) OR (organization_id IN ( SELECT user_org_ids(''billing.manage''::text) AS user_org_ids)))') and (to_regprocedure('public.platform_open_ended_orgs()') is not null and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.platform_open_ended_orgs()')), 'yok') = '1432d5b73d1fdc48f67bf2004058f974' and has_function_privilege('authenticated', to_regprocedure('public.platform_open_ended_orgs()'), 'execute') and not has_function_privilege('anon', to_regprocedure('public.platform_open_ended_orgs()'), 'execute') and not has_function_privilege('service_role', to_regprocedure('public.platform_open_ended_orgs()'), 'execute') and (select p.prosecdef from pg_proc p where p.oid = to_regprocedure('public.platform_open_ended_orgs()'))))) then
    raise exception 'DUR: platform_set_org_plan ya da ödeme olayı politikası beklenen önceki durumda değil; 05 geri dönüşü bu durumu kuramaz';
  end if;
  if coalesce((select string_agg(rp.role::text, ',' order by rp.role::text) from public.role_permissions rp where rp.permission = 'billing.manage'), 'yok') <> 'owner' then
    raise exception 'DUR: billing.manage yalnız sahipte değil';
  end if;
end
$koruma$;

-- ---- 20270524000001_subscription_term ----------------------------------------------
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
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not (to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status,timestamp with time zone)') is not null and to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status)') is null and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status,timestamp with time zone)')), 'yok') = '5e3a66bbdfcb6d8d3f66732d36efd156' and (has_function_privilege('authenticated', to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status,timestamp with time zone)'), 'execute') and not has_function_privilege('anon', to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status,timestamp with time zone)'), 'execute') and not has_function_privilege('service_role', to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status,timestamp with time zone)'), 'execute')) and (coalesce((select pg_get_expr(pol.polqual, pol.polrelid) from pg_policy pol where pol.polname = 'subscription_payment_events_read' and pol.polrelid = to_regclass('public.subscription_payment_events') and pol.polcmd = 'r' and pol.polpermissive and pol.polroles = array[to_regrole('authenticated')]::oid[]), 'yok') = '((( SELECT is_super_admin() AS is_super_admin) AND (( SELECT session_aal() AS session_aal) = ''aal2''::text)) OR (organization_id IN ( SELECT user_org_ids(''billing.manage''::text) AS user_org_ids)))') and (to_regprocedure('public.platform_open_ended_orgs()') is not null and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.platform_open_ended_orgs()')), 'yok') = '1432d5b73d1fdc48f67bf2004058f974' and has_function_privilege('authenticated', to_regprocedure('public.platform_open_ended_orgs()'), 'execute') and not has_function_privilege('anon', to_regprocedure('public.platform_open_ended_orgs()'), 'execute') and not has_function_privilege('service_role', to_regprocedure('public.platform_open_ended_orgs()'), 'execute') and (select p.prosecdef from pg_proc p where p.oid = to_regprocedure('public.platform_open_ended_orgs()')))) then
    raise exception 'KONTROL: fonksiyon gövdesi, yetkisi ya da politika beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

select (select count(*) from public.subscriptions s where s.status = 'active' and s.renewal_at is null and s.cancelled_at is null)::text as suresiz_aktif, (select count(*) from public.subscriptions)::text || ' / ' || (select count(*) from public.subscription_payment_events)::text as abonelik_odeme_olayi;
