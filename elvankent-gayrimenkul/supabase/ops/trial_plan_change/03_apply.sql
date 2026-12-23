-- =============================================================================
-- Denemede paket değişikliği (TP) — 3/5 UYGULAMA: supabase/pending/20270614000007_trial_plan_change.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Yalnız bir fonksiyon ekler; tablo, politika ve mevcut veri DEĞİŞMEZ.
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
  if not (to_regprocedure('public.is_super_admin()') is not null and to_regprocedure('public.session_aal()') is not null
            and to_regprocedure('public.log_security_event(uuid,text,uuid,text,text,text,jsonb,text)') is not null
            and to_regclass('public.plans') is not null and to_regclass('public.subscriptions') is not null
            and to_regclass('public.subscriptions_one_current_idx') is not null) then
    raise exception 'DUR: is_super_admin, session_aal, log_security_event, plans, subscriptions ya da tek güncel abonelik dizini yok';
  end if;
  -- Farklı imzalı aynı adlı fonksiyon varsa create or replace onu değiştirmez; elle incelenir
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_change_trial_plan'
            and oid is distinct from to_regprocedure('public.platform_change_trial_plan(uuid,text,text,timestamptz)')) > 0 then
    raise exception 'DUR: farklı imzalı platform_change_trial_plan var — elle incele (01''in 5. satırı)';
  end if;
end
$koruma$;

-- ---- 20270614000007_trial_plan_change ------------------------------------------------
create or replace function public.platform_change_trial_plan(
  p_org uuid,
  p_plan text,
  p_expected_plan text,
  p_expected_trial_end timestamptz
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_old record;
  v_new uuid;
begin
  if not (coalesce((select public.is_super_admin()), false) and (select public.session_aal()) = 'aal2') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- Ödeme olayları ve platform_set_org_plan ile aynı ofis kilidi; abonelik kilitten SONRA okunur
  perform pg_advisory_xact_lock(hashtextextended('payment:' || p_org::text, 0));
  if not exists (select 1 from public.plans where id = p_plan) then
    raise exception 'invalid_plan' using errcode = 'P0001';
  end if;
  select s.id, s.plan_id, s.status, s.trial_ends_at into v_old
    from public.subscriptions s
   where s.organization_id = p_org and s.status in ('trialing', 'active', 'past_due')
   order by s.started_at desc, s.created_at desc
   limit 1
   for update;
  if v_old.id is null or v_old.status <> 'trialing' then
    raise exception 'no_trial_subscription' using errcode = 'P0001';
  end if;
  if v_old.trial_ends_at is null or v_old.trial_ends_at <= now() then
    raise exception 'trial_expired' using errcode = 'P0001';
  end if;
  -- Ekran milisaniye duyarlığında gönderir (tarayıcı Date); yazılan bitiş her zaman satırdaki değerdir
  if date_trunc('milliseconds', v_old.trial_ends_at) is distinct from date_trunc('milliseconds', p_expected_trial_end) then
    raise exception 'subscription_changed' using errcode = 'P0001';
  end if;
  if v_old.plan_id = p_plan then
    return jsonb_build_object('result', 'unchanged', 'trial_ends_at', v_old.trial_ends_at);
  end if;
  if v_old.plan_id is distinct from p_expected_plan then
    raise exception 'subscription_changed' using errcode = 'P0001';
  end if;
  update public.subscriptions set status = 'cancelled', cancelled_at = now()
   where organization_id = p_org and status in ('trialing', 'active', 'past_due');
  insert into public.subscriptions (organization_id, plan_id, status, started_at, trial_ends_at)
  values (p_org, p_plan, 'trialing', now(), v_old.trial_ends_at)
  returning id into v_new;
  perform public.log_security_event(p_org, 'subscription.trial_plan_changed', (select auth.uid()), 'subscription', v_new::text, null,
    jsonb_build_object('plan_from', v_old.plan_id, 'plan_to', p_plan, 'trial_ends_at', v_old.trial_ends_at), null);
  return jsonb_build_object('result', 'changed', 'trial_ends_at', v_old.trial_ends_at);
end;
$$;

revoke all on function public.platform_change_trial_plan(uuid, text, text, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.platform_change_trial_plan(uuid, text, text, timestamptz) to authenticated;

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not (
    exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.platform_change_trial_plan(uuid,text,text,timestamptz)')
              and p.prosecdef and p.proconfig @> array['search_path=""']
              and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = '78e70c8f349d9e9b21e936af0995b2fc')
    and (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_change_trial_plan') = 1
    and not has_function_privilege('anon', 'public.platform_change_trial_plan(uuid,text,text,timestamptz)', 'execute')
    and not has_function_privilege('service_role', 'public.platform_change_trial_plan(uuid,text,text,timestamptz)', 'execute')
    and has_function_privilege('authenticated', 'public.platform_change_trial_plan(uuid,text,text,timestamptz)', 'execute')
    and not exists (select 1 from information_schema.routine_privileges where specific_schema = 'public' and routine_name = 'platform_change_trial_plan'
                      and grantee = 'PUBLIC')
  ) then
    raise exception 'KONTROL: fonksiyon öznitelikleri, gövde özeti (04 ile aynı) ya da yetkileri beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
