-- =============================================================================
-- Denemedeki ofiste paket değişikliği TEK işlemde; deneme bitişi değişmez (TP)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya kendiliğinden uygulanmaz; yayın sahibin yazılı onayıyla
-- supabase/ops/trial_plan_change/ runbook'u (01–05) ile yapılır.
--
-- Önce: platform_set_org_plan her "Deneme" atamasında yeni 14 günlük kayıt açar. Konsol eski bitişi İKİNCİ bir istekle geri
--   yazıyordu; ikinci istek başarısız olursa ya da birincinin yanıtı kaybolursa ofisin kalan deneme süresi 14 güne iniyordu.
-- Şimdi: platform_change_trial_plan(ofis, yeni paket, beklenen paket, beklenen bitiş) eski satırı kapatır, yeni satırı ESKİ
--   bitişle açar ve denetim kaydını yazar. Hepsi tek işlemdir: ya tamamı olur ya hiçbiri.
--   * Yalnız iki adımlı doğrulanmış (aal2) süper yönetici; service_role, SQL Editor, ofis kullanıcısı ve ziyaretçi çağıramaz.
--   * Ödeme olayları ve (20270524000001 uygulanmışsa) platform_set_org_plan ile aynı ofis kilidi: eşzamanlı istekler sırayla
--     işlenir. O dosya uygulanmamışsa satır kilidi ve tek güncel abonelik dizini korur (ikinci istek hata alır, veri yitmez).
--   * Ofis denemede değilse (ör. arada ödenmiş aboneliğe geçmişse) 'no_trial_subscription'; deneme bitmişse 'trial_expired';
--     paket ya da bitiş ekranda görülenden farklıysa 'subscription_changed'. Reddedilen istek hiçbir satır yazmaz.
--   * Yinelenen istek (paket zaten istenen paket, bitiş aynı) 'unchanged' döner; yeni satır ve denetim kaydı açılmaz.
--
-- Değişmeyenler: platform_set_org_plan ("Aktif", "Ödeme gecikmiş", denemeye dönüş, bitmiş denemeyi yenileme),
-- platform_set_trial_end, ödeme olayları, tablolar, politikalar, veri. Yalnız bir fonksiyon eklenir.
-- Bağımlılık: yalnız ana migration'lar (plans, subscriptions, is_super_admin, log_security_event; session_aal: 20260928000002). Başka bekleyen dosyaya bağlı değildir.
-- Testler: tests/security/trial-plan-change.test.mjs (TP-01…).
--
-- GERİ DÖNÜŞ: (05_rollback.sql; veri kaldırmaz: yazılmış abonelik satırları ve denetim kayıtları kalır)
--   drop function if exists public.platform_change_trial_plan(uuid, text, text, timestamptz);
-- =============================================================================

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
