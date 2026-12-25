-- =============================================================================
-- Abonelik dönemi: elle plan atamada süresiz tam hak yok; ödeme olayları yalnız faturalama yetkilisine — 5/5 GERİ DÖNÜŞ (20270524000001_subscription_term.sql'i geri alır)
--
-- platform_set_org_plan eski 3 parametreli tanımına (20260926000007_v2_security.sql) ve ödeme olayı okuma politikası
-- settings.manage tanımına (20261207000001_subscription_entitlements.sql) BİREBİR döner. Hiçbir veri değişmez: ST ile
-- girilmiş dönem sonları (renewal_at) ve denetim kayıtları kalır.
--
-- Geri almada YALNIZ bu betik çalışır; uygulama sürümü geri ALINMAZ. Yeni uygulama eski veritabanıyla kapalı başarısız
-- olur: konsolda "Aktif" atama "bekleyen migration ST" mesajıyla reddedilir, süresiz abonelik açılmaz (deneme / ödeme
-- gecikmesi ataması çalışır). Eski uygulama ise eski fonksiyonla "Aktif" atamada yeniden SÜRESİZ tam hak açar.
--
-- DUR: P6 ödeme çekirdeği (payment_provider) kuruluysa bu betik çalışmaz. PP, ödeme olayı okuma kuralının ST hâlini
-- (aal2 süper yönetici + billing.manage) varsayar; geri dönüş genişletilmiş ödeme olaylarını settings.manage'li yöneticiye
-- açardı. Sıra: önce payment_extension/05 (varsa), sonra payment_provider/05, sonra bu betik.
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
begin
  if to_regprocedure('public.office_payments(uuid)') is not null then
    raise exception 'DUR: önce payment_refund (IK) geri alınır (bu paketin fonksiyonlarını kullanır)';
  end if;
  if to_regclass('public.org_billing_profiles') is not null or to_regclass('public.payment_unmatched_events') is not null
     or to_regclass('public.plan_provider_refs') is not null then
    raise exception 'DUR: payment_provider (P6 ödeme çekirdeği) kurulu; önce payment_provider/05 ile geri alın (PP, ST okuma kuralını varsayar)';
  end if;
end
$koruma$;

drop function if exists public.platform_set_org_plan(uuid, text, public.subscription_status, timestamptz);
drop function if exists public.platform_open_ended_orgs();

create or replace function public.platform_set_org_plan(p_org uuid, p_plan text, p_status public.subscription_status default 'active')
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform public.assert_super_admin();
  if not exists (select 1 from public.plans where id = p_plan) then
    raise exception 'invalid_plan' using errcode = 'P0001';
  end if;
  update public.subscriptions set status = 'cancelled', cancelled_at = now()
   where organization_id = p_org and status in ('trialing', 'active', 'past_due');
  insert into public.subscriptions (organization_id, plan_id, status, started_at, trial_ends_at)
  values (p_org, p_plan, p_status, now(), case when p_status = 'trialing' then now() + interval '14 days' end);
end;
$$;
revoke all on function public.platform_set_org_plan(uuid, text, public.subscription_status) from public, anon;
grant execute on function public.platform_set_org_plan(uuid, text, public.subscription_status) to authenticated, service_role;

drop policy if exists subscription_payment_events_read on public.subscription_payment_events;
create policy subscription_payment_events_read on public.subscription_payment_events
  for select to authenticated
  using ((select public.is_super_admin()) or organization_id in (select public.user_org_ids('settings.manage')));

do $kontrol$
begin
  if not (to_regprocedure('public.platform_open_ended_orgs()') is null and to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status)') is not null and to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status,timestamp with time zone)') is null and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status)')), 'yok') = '31850384ebd43c2c946a0fc4d48bb274' and (has_function_privilege('authenticated', to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status)'), 'execute') and has_function_privilege('service_role', to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status)'), 'execute') and not has_function_privilege('anon', to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status)'), 'execute')) and (coalesce((select pg_get_expr(pol.polqual, pol.polrelid) from pg_policy pol where pol.polname = 'subscription_payment_events_read' and pol.polrelid = to_regclass('public.subscription_payment_events') and pol.polcmd = 'r' and pol.polpermissive and pol.polroles = array[to_regrole('authenticated')]::oid[]), 'yok') like '%is_super_admin()%' and coalesce((select pg_get_expr(pol.polqual, pol.polrelid) from pg_policy pol where pol.polname = 'subscription_payment_events_read' and pol.polrelid = to_regclass('public.subscription_payment_events') and pol.polcmd = 'r' and pol.polpermissive and pol.polroles = array[to_regrole('authenticated')]::oid[]), 'yok') like '%user_org_ids(''settings.manage''::text)%' and coalesce((select pg_get_expr(pol.polqual, pol.polrelid) from pg_policy pol where pol.polname = 'subscription_payment_events_read' and pol.polrelid = to_regclass('public.subscription_payment_events') and pol.polcmd = 'r' and pol.polpermissive and pol.polroles = array[to_regrole('authenticated')]::oid[]), 'yok') not like '%billing.manage%')) then
    raise exception 'KONTROL: geri dönüş sonrası fonksiyon ya da politika önceki tanımla aynı değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

notify pgrst, 'reload schema';
commit;
