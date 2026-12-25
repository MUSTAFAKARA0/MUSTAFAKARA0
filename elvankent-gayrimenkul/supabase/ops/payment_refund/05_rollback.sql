-- =============================================================================
-- Havale iadesi, dönemi ileri alan yollar ve platform yöneticisinin kimliği (IK) — 5/5 GERİ DÖNÜŞ (20270619000001_payment_refund.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). İade kaydı varsa DURUR (geri dönüş onu yok ederdi). Yönetici adları
-- işlem kaydına geri yazılır: hiçbir ad kaybolmaz, ama ofis yeniden görür. Plan ve deneme işlemiyle yazılmış ödeme satırları kalır (UT'nindir).
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
declare n bigint := 0;
begin
  if to_regclass('public.subscription_extension_refunds') is not null then
    lock table public.subscription_extension_refunds in share row exclusive mode;
    execute 'select count(distinct refund_id) from public.subscription_extension_refunds' into n;
  end if;
  if n > 0 then
    raise exception 'DUR: % iade kaydı var; geri dönüş bu kayıtları ve düzeltmelerini silerdi', n;
  end if;
  if to_regclass('public.audit_platform_actors') is not null then
    lock table public.audit_logs in share row exclusive mode;
    execute 'update public.audit_logs a set actor_id = x.actor_id, actor_label = x.actor_label from public.audit_platform_actors x where x.audit_id = a.id';
  end if;
end
$koruma$;

drop trigger if exists zz_audit_logs_platform_actor on public.audit_logs;
drop function if exists public.audit_logs_platform_actor();
drop function if exists public.audit_is_platform_action(uuid, uuid, text);
drop table if exists public.audit_platform_actors;
drop policy if exists subscription_payment_events_actor_platform_only on public.subscription_payment_events;
drop policy if exists audit_refund_platform_only on public.audit_logs;
drop trigger if exists subscription_payment_refund_floor on public.subscription_extension_corrections;
drop function if exists public.subscription_payment_refund_floor();
drop function if exists public.platform_add_refund(uuid, uuid, numeric, date, text);
drop function if exists public.platform_correct_refund(uuid, integer, boolean, numeric, date, text, text);
drop function if exists public.platform_refund_history(uuid);
drop function if exists public.extension_refunds(uuid);
drop function if exists public.office_payments(uuid);
drop table if exists public.subscription_extension_refunds;
drop function if exists public.subscription_refund_check();
drop function if exists public.subscription_refund_guard();
drop function if exists public.platform_set_org_plan_typed(uuid, text, public.subscription_status, timestamptz, text, numeric, date, text);
drop function if exists public.platform_set_trial_end_typed(uuid, timestamptz, text, numeric, date, text);
drop function if exists public.extension_event_write(uuid, uuid, timestamptz, text, numeric, date, text);
grant execute on function public.platform_set_org_plan(uuid, text, public.subscription_status, timestamptz) to authenticated;
grant execute on function public.platform_set_trial_end(uuid, timestamptz) to authenticated;
grant execute on function public.platform_apply_payment_event(text, text, public.payment_event_kind, timestamptz, text, uuid, timestamptz, numeric, public.currency_code, text) to authenticated;
notify pgrst, 'reload schema';

do $kontrol$
begin
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('platform_set_org_plan_typed', 'platform_set_trial_end_typed', 'extension_event_write', 'platform_add_refund', 'platform_correct_refund', 'platform_refund_history', 'extension_refunds', 'office_payments', 'subscription_refund_guard', 'subscription_refund_check', 'subscription_payment_refund_floor', 'audit_is_platform_action', 'audit_logs_platform_actor'))
     or to_regclass('public.subscription_extension_refunds') is not null or to_regclass('public.audit_platform_actors') is not null
     or exists (select 1 from pg_policies where schemaname = 'public' and policyname in ('subscription_payment_events_actor_platform_only', 'audit_refund_platform_only'))
     or not has_function_privilege('authenticated', 'public.platform_set_org_plan(uuid,text,public.subscription_status,timestamp with time zone)', 'execute')
     or not has_function_privilege('authenticated', 'public.platform_set_trial_end(uuid,timestamptz)', 'execute')
     or not coalesce(has_function_privilege('authenticated', to_regprocedure('public.platform_apply_payment_event(text,text,public.payment_event_kind,timestamptz,text,uuid,timestamptz,numeric,public.currency_code,text)'), 'execute'), false) then
    raise exception 'KONTROL: fonksiyon, tablo ya da okuma kuralı kaldı, ya da eski fonksiyonların yetkisi dönmedi; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
