-- =============================================================================
-- Şifre değişikliği bekleyen oturuma veritabanı kapısı (supabase/pending/20270614000004_password_flag_db_gate.sql, G-SEC-11 C-2, PG) — 5/5 GERİ DÖNÜŞ
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). İki fonksiyon 20260928000002_stage3_mfa.sql tanımına BİREBİR
-- döner (LR-14 denetler). Veri değişmez; veri durağı gerekmez.
-- DİKKAT: geri dönüşten sonra C-2 yeniden açılır (kapı yalnız uygulama katmanında kalır).
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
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
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'password_change_required') then
    raise exception 'DUR: profiles.password_change_required yok';
  end if;
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.user_org_ids(text)')), '') not in ('87e693c52913e55ed169f0bce20bd182', '579fbe04b84066e3518119d75c668a22')
     or coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.set_require_admin_mfa(uuid,boolean)')), '') not in ('76509f39cc8a8d9052c2b3bf0af6a246', '1e51186558969618cc045009c32623d9') then
    raise exception 'DUR: user_org_ids() ya da set_require_admin_mfa() gövdesi incelenen sürüm değil';
  end if;
end
$koruma$;

create or replace function public.user_org_ids(p_permission text default null)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
    from public.organization_members m
    join public.organizations o on o.id = m.organization_id and o.status = 'active'
   where m.user_id = (select auth.uid())
     and m.status = 'active'
     and (
       p_permission is null
       or exists (
         select 1 from public.role_permissions rp
          where rp.role = m.role and rp.permission = p_permission
       )
     )
     and (
       (select public.session_aal()) = 'aal2'
       or (
         not (select public.user_has_mfa())
         and not (o.require_admin_mfa and m.role in ('owner', 'admin'))
       )
     );
$$;

create or replace function public.set_require_admin_mfa(p_org uuid, p_value boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.organization_members m
     where m.organization_id = p_org and m.user_id = (select auth.uid())
       and m.status = 'active' and m.role = 'owner'
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if (select public.session_aal()) <> 'aal2' then
    raise exception 'mfa_required' using errcode = 'P0001';
  end if;
  update public.organizations set require_admin_mfa = p_value where id = p_org;
  perform public.write_audit(p_org, 'settings.updated', 'settings', p_org::text, null,
    jsonb_build_object('fields', jsonb_build_array('require_admin_mfa'), 'value', p_value));
end;
$$;

drop policy if exists "site_configs_password_gate" on public.site_configs;
notify pgrst, 'reload schema';

do $kontrol$
begin
  if (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.user_org_ids(text)')) is distinct from '87e693c52913e55ed169f0bce20bd182'
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.set_require_admin_mfa(uuid,boolean)')) is distinct from '76509f39cc8a8d9052c2b3bf0af6a246'
     or (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.user_org_ids(text)'), to_regprocedure('public.set_require_admin_mfa(uuid,boolean)')) and p.prosecdef and p.proconfig @> array['search_path=""']) <> 2
     or exists (select 1 from pg_policy where polrelid = to_regclass('public.site_configs') and polname = 'site_configs_password_gate' and not polpermissive and polcmd = 'r' and pg_get_expr(polqual, polrelid) like '%password_change_required%')
     or coalesce((select string_agg(coalesce(r.rolname, 'PUBLIC'), ',' order by coalesce(r.rolname, 'PUBLIC') collate "C")
                    from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
                    left join pg_roles r on r.oid = x.grantee
                   where p.oid = to_regprocedure('public.user_org_ids(text)') and coalesce(r.rolname, 'PUBLIC') in ('anon', 'authenticated', 'service_role', 'PUBLIC')), 'yok') <> 'anon,authenticated,service_role'
     or coalesce((select string_agg(coalesce(r.rolname, 'PUBLIC'), ',' order by coalesce(r.rolname, 'PUBLIC') collate "C")
                    from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
                    left join pg_roles r on r.oid = x.grantee
                   where p.oid = to_regprocedure('public.set_require_admin_mfa(uuid,boolean)') and coalesce(r.rolname, 'PUBLIC') in ('anon', 'authenticated', 'service_role', 'PUBLIC')), 'yok') <> 'authenticated,service_role' then
    raise exception 'KONTROL: fonksiyonlar eski tanımına dönmedi ya da politika kaldı; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
