-- =============================================================================
-- Site durumu ve herkese açık okuma kapsamı (SD)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya kendiliğinden uygulanmaz. Yayına sahibin yazılı onayı ve
-- supabase/ops/site_visibility/ betikleriyle alınır.
--
-- Herkese açık okuma, sitenin yayın durumuyla aynı kapsama gelir. Ofisin kendi üyeleri, platform yöneticisi ve sunucu için
-- kapsam değişmez. Yayındaki siteler aynı kalır.
--
-- Değişmeyenler: tablo, veri, politika, yetki. Tekrar çalıştırılabilir.
--
-- Bağımlılık: 20261207000001 (org_entitlement_core). Kod sırası: panel önizlemesi için önce uygulama kodu yayında olmalı.
-- Sınama: tests/security/site-visibility.test.mjs (SD-01…08).
--
-- GERİ DÖNÜŞ: iki fonksiyon önceki tanımına BİREBİR döndürülür. Gövdeler yalnız supabase/ops/site_visibility/05_rollback.sql
-- içindedir; aşağıdaki satırlar tek başına geri almaz:
--   alter function public.active_org_ids() set search_path = '';
--   alter function public.public_site_config(uuid) set search_path = '';
-- =============================================================================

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
         end
     and (
       not exists (select 1 from public.site_configs c where c.organization_id = o.id and c.site_status <> 'active')
       or (select auth.role()) = 'service_role'
       or o.id in (select m.id from public.member_org_ids() m(id))
       or (select public.is_super_admin())
     );
$$;

create or replace function public.public_site_config(p_org uuid)
returns table (published jsonb, published_version integer, site_status text, maintenance_message text, feature_overrides jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when c.organization_id in (select a.id from public.active_org_ids() a(id)) then c.published
           else coalesce((select jsonb_object_agg(k.key, k.value) from jsonb_each(c.published) k
                           where k.key in ('theme', 'colors', 'typography', 'style')), '{}'::jsonb)
         end,
         c.published_version, c.site_status, c.maintenance_message, c.feature_overrides
    from public.site_configs c
    join public.organizations o on o.id = c.organization_id and o.status = 'active'
   where c.organization_id = p_org;
$$;
