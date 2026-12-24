-- =============================================================================
-- Platform bilgisi ve marka deposu (PB) — BEKLEYEN: canlıya kendiliğinden uygulanmaz; runbook supabase/ops/platform_exposure
--
--   1) org_plan: paket, abonelik durumu ve sınırlar yalnız üyeye, süper yöneticiye ve sunucuya; ziyaretçi yalnız özellik bayraklarını görür.
--   2) platform_record_payment_event: oturumla çağrılamaz, yalnız sunucu.
--   3) site_configs (site taslağı): iki adımlı doğrulaması tamamlanmamış oturuma kapalı.
--   4) branding kovası: yalnız uygulamanın ürettiği yol kalıbı ve ofis başına en çok 200 dosya. Var olan dosyalar etkilenmez.
--
-- Bağımlılık: 20261025000002 (ops02_limits), 20261207000001 (subscription_entitlements). Uygulama değişikliği gerekmez; dönüş şekli aynıdır.
--
-- GERİ DÖNÜŞ: org_plan 20261025000002 tanımına, iki depolama kuralı 20260926000008 tanımına döner (önceki davranış geri gelir):
--   drop policy if exists "site_configs_session_gate" on public.site_configs;
--   drop policy if exists "branding_insert" on storage.objects;
--   drop policy if exists "branding_update" on storage.objects;
--   drop function if exists public.branding_upload_allowed(text);
--   grant execute on function public.platform_record_payment_event(uuid, text, text, public.payment_event_status, timestamptz, numeric, public.currency_code) to authenticated;
-- =============================================================================

create or replace function public.org_plan(p_org uuid)
returns table (
  plan_id text,
  subscription_status public.subscription_status,
  max_users integer,
  max_properties integer,
  max_storage_mb integer,
  crm_enabled boolean,
  analytics_enabled boolean,
  pdf_enabled boolean,
  custom_domain_enabled boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  -- Paket kimliği, abonelik durumu ve sınırlar yalnız ofisin üyesine, süper yöneticiye ve sunucuya döner. Ziyaretçi (sitenin özellik
  -- bayrakları) ve başka ofis boş değer görür. Sınırlar null DEĞİL 0 döner: null "sınırsız" demektir, 0 kotayı kapalı tutar.
  -- Tetikleyici içinden gelen kota denetimi (pg_trigger_depth) her zaman gerçek sınırları okur.
  select case when g.tam then q.plan_id end,
         case when g.tam then q.subscription_status end,
         case when g.tam then q.max_users else 0 end,
         case when g.tam then q.max_properties else 0 end,
         case when g.tam then q.max_storage_mb else 0 end,
         q.crm_enabled, q.analytics_enabled, q.pdf_enabled, q.custom_domain_enabled
    from (
  (select p.id, s.status, p.max_users, p.max_properties, p.max_storage_mb,
          coalesce((f.feature_overrides->>'crm')::boolean, p.crm_enabled),
          coalesce((f.feature_overrides->>'analytics')::boolean, p.analytics_enabled),
          coalesce((f.feature_overrides->>'pdf')::boolean, p.pdf_enabled),
          coalesce((f.feature_overrides->>'custom_domain')::boolean, p.custom_domain_enabled)
     from public.subscriptions s
     join public.plans p on p.id = s.plan_id
     left join public.site_configs f on f.organization_id = s.organization_id
    where s.organization_id = p_org
      and s.status in ('trialing', 'active', 'past_due')
    limit 1)
  union all
  -- Son aboneliğin durumu (iptal/süresi doldu) yalnızca kurumun üyesine ve süper admine gösterilir;
  -- anonim ziyaretçi ve başka kiracı null görür (limitler yine 0). Etkin abonelik satırı (ilk kol)
  -- önceden olduğu gibi herkese açıktır; site özellik bayrakları anonim istekle okunur.
  select null::text,
         case when public.is_super_admin() or exists (select 1 from public.user_org_ids() x(id) where x.id = p_org)
              then (select s.status from public.subscriptions s
                     where s.organization_id = p_org
                     order by s.created_at desc limit 1)
         end,
         0, 0, 0, false, false, false, false
   where coalesce((select ps.enforce_subscription_limits from public.platform_settings ps where ps.id), false)
     and not exists (
       select 1 from public.subscriptions s
        where s.organization_id = p_org and s.status in ('trialing', 'active', 'past_due'))
    ) q(plan_id, subscription_status, max_users, max_properties, max_storage_mb, crm_enabled, analytics_enabled, pdf_enabled, custom_domain_enabled)
    cross join (
      select coalesce(pg_catalog.current_setting('role', true), '') not in ('anon', 'authenticated')
          or pg_catalog.pg_trigger_depth() > 0
          or p_org in (select public.member_org_ids())
          or (select public.is_super_admin()) as tam
    ) g;
$$;

-- Eski ödeme kaydı fonksiyonu: uygulama çağırmaz; yalnız sunucu anahtarıyla (elle işlemler platform_apply_payment_event /
-- platform_extend_subscription ile, iki adımlı doğrulamalı oturumla yapılır)
revoke execute on function public.platform_record_payment_event(uuid, text, text, public.payment_event_status, timestamptz, numeric, public.currency_code) from authenticated;

-- Site taslağı: iki adımlı doğrulaması tamamlanmamış oturum okuyamaz (var olan okuma kuralıyla VE'lenir; yayındaki site etkilenmez)
drop policy if exists "site_configs_session_gate" on public.site_configs;
create policy "site_configs_session_gate" on public.site_configs as restrictive for select to authenticated
  using (organization_id in (select public.user_org_ids()) or (select public.is_super_admin()));

create or replace function public.branding_upload_allowed(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  -- Uygulamanın ürettiği yol: organizations/{ofis}/branding/{tür}-{16 onaltılık}-{en}x{boy}.png|jpg (src/site-editor/branding.ts)
  if p_name is null
     or p_name !~ '^organizations/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/branding/(logo|logo_mobile|favicon|hero|og)-[0-9a-f]{16}-[0-9]{1,5}x[0-9]{1,5}[.](png|jpg)$' then
    return false;
  end if;
  v_org := split_part(p_name, '/', 2)::uuid;
  if not exists (select 1 from public.user_org_ids('settings.manage') x(id) where x.id = v_org) then
    return false;
  end if;
  -- Ofis başına en çok 200 marka dosyası (dosya başına 2 MB kova sınırıyla en çok 400 MB)
  return (select count(*) from storage.objects o
           where o.bucket_id = 'branding' and o.name like 'organizations/' || v_org::text || '/%') < 200;
end;
$$;
revoke all on function public.branding_upload_allowed(text) from public, anon, service_role;
grant execute on function public.branding_upload_allowed(text) to authenticated;

drop policy if exists "branding_insert" on storage.objects;
create policy "branding_insert" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'branding'
    and (storage.foldername(name))[1] = 'organizations'
    and (storage.foldername(name))[2] in (select x.id::text from public.user_org_ids('settings.manage') as x(id))
    and public.branding_upload_allowed(name)
  );
drop policy if exists "branding_update" on storage.objects;
create policy "branding_update" on storage.objects for update to authenticated
  using (
    bucket_id = 'branding'
    and (storage.foldername(name))[1] = 'organizations'
    and (storage.foldername(name))[2] in (select x.id::text from public.user_org_ids('settings.manage') as x(id))
  )
  with check (
    bucket_id = 'branding'
    and public.branding_upload_allowed(name)
  );

notify pgrst, 'reload schema';
