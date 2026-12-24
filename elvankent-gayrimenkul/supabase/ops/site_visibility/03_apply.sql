-- =============================================================================
-- Site durumu ve herkese açık okuma kapsamı (supabase/pending/20270616000003_site_visibility.sql, SD) — 3/5 UYGULAMA (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · uygulama kodu yayında · sahibin yazılı onayı.
-- Yalnız iki fonksiyon değişir; tablo, veri, politika ve yetki DEĞİŞMEZ.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 03_apply.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

create temp table sd_once on commit drop as
  select (select string_agg(concat_ws(' · ', p.oid::regprocedure::text, 'sahip ' || pg_get_userbyid(p.proowner), case when p.prosecdef then 'definer' else 'invoker' end, p.provolatile::text, coalesce(array_to_string(p.proconfig, ','), 'ayar yok'), coalesce(p.proacl::text, 'varsayılan yetki')), ' | ' order by p.proname) from pg_proc p where p.oid in (to_regprocedure('public.active_org_ids()'), to_regprocedure('public.public_site_config(uuid)'))) as ozellik, (select concat_ws(' / ', (select count(*) from public.organizations), (select count(*) from public.properties), (select count(*) from public.media_assets), (select count(*) from public.posts), (select count(*) from public.pages), (select count(*) from public.region_pages), (select count(*) from public.collections), (select count(*) from public.site_configs))) as sayilar, (select count(*)::text || ' ofis · ' || coalesce(md5(string_agg(o.id::text, ',' order by o.id)), 'yok') from public.organizations o join public.site_configs c on c.organization_id = o.id and c.site_status = 'active' where o.status = 'active' and o.id in (select a.id from public.active_org_ids() a(id))) as acik;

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
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.active_org_ids()')), 'yok') not in ('fdc36fe7bd0aafe8409cce21d6cff54b', 'f5b3a8c33248ec072baa90019f418200') or coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.public_site_config(uuid)')), 'yok') not in ('4e29372f8963c7cfd663b5f443a9066b', 'eacafd6581301a5596dc202d70030f10') then
    raise exception 'DUR: fonksiyon gövdesi incelenen sürüm değil';
  end if;
  if (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.active_org_ids()'), to_regprocedure('public.public_site_config(uuid)')) and p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=""']) <> 2 or not (to_regprocedure('public.member_org_ids()') is not null and to_regprocedure('public.is_super_admin()') is not null and to_regprocedure('auth.role()') is not null and to_regprocedure('public.org_entitlement_core(uuid)') is not null) then
    raise exception 'DUR: fonksiyonların kipi, arama yolu ya da bağımlılıkları beklenen biçimde değil';
  end if;
end
$koruma$;

-- ---- 20270616000003_site_visibility ------------------------------------------------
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
-- ---- gövde sonu

do $kontrol$
begin
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.active_org_ids()')), 'yok') <> 'f5b3a8c33248ec072baa90019f418200' or coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.public_site_config(uuid)')), 'yok') <> 'eacafd6581301a5596dc202d70030f10' or (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.active_org_ids()'), to_regprocedure('public.public_site_config(uuid)')) and p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=""']) <> 2 then
    raise exception 'KONTROL: gövde, kip ya da arama yolu beklenen değil; işlem geri alınıyor';
  end if;
  if (select ozellik from sd_once) is distinct from (select string_agg(concat_ws(' · ', p.oid::regprocedure::text, 'sahip ' || pg_get_userbyid(p.proowner), case when p.prosecdef then 'definer' else 'invoker' end, p.provolatile::text, coalesce(array_to_string(p.proconfig, ','), 'ayar yok'), coalesce(p.proacl::text, 'varsayılan yetki')), ' | ' order by p.proname) from pg_proc p where p.oid in (to_regprocedure('public.active_org_ids()'), to_regprocedure('public.public_site_config(uuid)'))) then
    raise exception 'KONTROL: fonksiyonların sahibi ya da yetkisi değişti; işlem geri alınıyor';
  end if;
  if (select acik from sd_once) is distinct from (select count(*)::text || ' ofis · ' || coalesce(md5(string_agg(o.id::text, ',' order by o.id)), 'yok') from public.organizations o join public.site_configs c on c.organization_id = o.id and c.site_status = 'active' where o.status = 'active' and o.id in (select a.id from public.active_org_ids() a(id))) then
    raise exception 'KONTROL: yayındaki ofislerin kapsamı değişti; işlem geri alınıyor';
  end if;
  if (select count(*) from public.active_org_ids() a(id) join public.site_configs c on c.organization_id = a.id and c.site_status <> 'active') <> 0 then
    raise exception 'KONTROL: kapsam beklenen değil; işlem geri alınıyor';
  end if;
  if (select sayilar from sd_once) is distinct from (select concat_ws(' / ', (select count(*) from public.organizations), (select count(*) from public.properties), (select count(*) from public.media_assets), (select count(*) from public.posts), (select count(*) from public.pages), (select count(*) from public.region_pages), (select count(*) from public.collections), (select count(*) from public.site_configs))) then
    raise exception 'KONTROL: kayıt sayıları işlem sırasında değişti; işlem geri alınıyor, yeniden deneyin';
  end if;
end
$kontrol$;

commit;
