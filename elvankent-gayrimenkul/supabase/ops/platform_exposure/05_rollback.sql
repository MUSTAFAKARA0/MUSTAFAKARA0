-- =============================================================================
-- Platform bilgisi ve marka deposu (PB) — 5/5 GERİ DÖNÜŞ (20270615000004_platform_exposure.sql dosyasını geri alır)
--
-- DİKKAT: geri dönüş, bu paketin kapattığı davranışları GERİ AÇAR (README). Dosya ve kayıt silinmez.
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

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
        where s.organization_id = p_org and s.status in ('trialing', 'active', 'past_due'));
$$;

drop policy if exists "site_configs_session_gate" on public.site_configs;
drop policy if exists "branding_insert" on storage.objects;
create policy "branding_insert" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'branding'
    and (storage.foldername(name))[1] = 'organizations'
    and (storage.foldername(name))[2] in (select x.id::text from public.user_org_ids('settings.manage') as x(id))
  );
drop policy if exists "branding_update" on storage.objects;
create policy "branding_update" on storage.objects for update to authenticated
  using (
    bucket_id = 'branding'
    and (storage.foldername(name))[1] = 'organizations'
    and (storage.foldername(name))[2] in (select x.id::text from public.user_org_ids('settings.manage') as x(id))
  );
drop function if exists public.branding_upload_allowed(text);

grant execute on function public.platform_record_payment_event(uuid, text, text, public.payment_event_status, timestamptz, numeric, public.currency_code) to authenticated;

do $kontrol$
begin
  if (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.org_plan(uuid)')) is distinct from '2c003a00cf1dcb95257ba9addf5e994f' then
    raise exception 'KONTROL: önceki tanım beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

notify pgrst, 'reload schema';
commit;
