-- =============================================================================
-- Platform bilgisi ve marka deposu (PB) — 3/5 UYGULAMA: supabase/pending/20270615000004_platform_exposure.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- İki fonksiyon tanımı, bir yetki kısıtı, bir okuma kuralı, iki depolama kuralı. Hiçbir kayıt ve dosya değişmez.
-- Kural değişimi site_configs ve storage.objects tablolarını çok kısa süre kilitler (3 sn'de alınamazsa durur). Kod sırası serbest.
--   Supabase SQL Editor: dosyanın TAMAMI tek sorgu olarak Run · psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 03_apply.sql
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
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.org_plan(uuid)')), 'yok') not in ('2c003a00cf1dcb95257ba9addf5e994f', '2ae778f9dc21d7075d5de949afa6b854') then
    raise exception 'DUR: org_plan(uuid) gövdesi incelenen sürümle aynı değil (ön koşul modülü eksik ya da farklı)';
  end if;
  if to_regprocedure('public.platform_record_payment_event(uuid,text,text,public.payment_event_status,timestamp with time zone,numeric,public.currency_code)') is null or (select count(*) from pg_policies x where x.schemaname = 'storage' and x.tablename = 'objects' and x.policyname in ('branding_insert', 'branding_update')) <> 2 then
    raise exception 'DUR: platform_record_payment_event ya da marka deposu kuralları yok (ön koşul eksik)';
  end if;
end
$koruma$;

-- ---- 20270615000004_platform_exposure ----------------------------------------------------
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
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.org_plan(uuid)')) is distinct from '2ae778f9dc21d7075d5de949afa6b854'
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.branding_upload_allowed(text)')) is distinct from '11ac5ef4e68811b2a8d4dc4f7e50a110' then
    raise exception 'KONTROL: gövde özetleri beklenen değil; işlem geri alınıyor';
  end if;
  if coalesce(has_function_privilege('authenticated', to_regprocedure('public.platform_record_payment_event(uuid,text,text,public.payment_event_status,timestamp with time zone,numeric,public.currency_code)'), 'execute'), false) or not coalesce(has_function_privilege('service_role', to_regprocedure('public.platform_record_payment_event(uuid,text,text,public.payment_event_status,timestamp with time zone,numeric,public.currency_code)'), 'execute'), false) or (select count(*) from pg_policies x where x.schemaname = 'public' and x.tablename = 'site_configs' and x.policyname = 'site_configs_session_gate' and x.permissive = 'RESTRICTIVE' and x.cmd = 'SELECT') <> 1 or (select count(*) from pg_policies x where x.schemaname = 'storage' and x.tablename = 'objects' and x.policyname in ('branding_insert', 'branding_update') and x.with_check like '%branding_upload_allowed%') <> 2 then
    raise exception 'KONTROL: yetkiler ya da kurallar beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

select 'PB uygulandı' as sonuc;
