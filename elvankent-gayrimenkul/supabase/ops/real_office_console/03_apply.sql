-- =============================================================================
-- Konsolda "gerçek ofis" işareti (supabase/pending/20270627000001_real_office_console.sql, GO) — 3/5 UYGULAMA (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Yalnız bir fonksiyon ekler. Hiçbir ofis işaretlenmez, mevcut veri DEĞİŞMEZ.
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
  if not (to_regclass('public.org_feature_grants') is not null
            and to_regprocedure('public.is_super_admin()') is not null and to_regprocedure('public.session_aal()') is not null
            and to_regprocedure('public.platform_admin_mfa_required()') is not null
            and to_regprocedure('public.log_security_event(uuid,text,uuid,text,text,text,jsonb,text)') is not null) then
    raise exception 'DUR: feature_matrix ya da platform_admin_mfa uygulanmamış (01''in 2. satırı)';
  end if;
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'platform_set_real_office'
                   and p.oid is distinct from to_regprocedure('public.platform_set_real_office(uuid,text,boolean)')) then
    raise exception 'DUR: aynı adlı, farklı imzalı fonksiyon var (01''in 5. satırı)';
  end if;
end
$koruma$;

-- ---- 20270627000001_real_office_console -------------------------------------------
create or replace function public.platform_set_real_office(p_org uuid, p_slug text, p_real boolean)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_slug text;
  v_grant public.org_feature_grants%rowtype;
  v_marked boolean;
begin
  if not (coalesce((select public.is_super_admin()), false) and (select public.session_aal()) = 'aal2') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- Aynı ofiste iki işlem sıraya girer; işaret kilitten SONRA okunur
  select o.slug into v_slug from public.organizations o where o.id = p_org for no key update;
  if not found or p_real is null then
    raise exception 'invalid_organization' using errcode = 'P0001';
  end if;
  if p_slug is distinct from v_slug then
    raise exception 'confirmation_required' using errcode = 'P0001';
  end if;
  select * into v_grant from public.org_feature_grants g where g.organization_id = p_org and g.feature_key = 'org.demo';
  if v_grant.enabled then
    raise exception 'fictional_office' using errcode = 'P0001';
  end if;
  v_marked := v_grant.enabled is false and (v_grant.expires_at is null or v_grant.expires_at > now());
  if v_marked = p_real then
    return 'unchanged';
  end if;
  if p_real then
    insert into public.org_feature_grants (organization_id, feature_key, enabled, reason, granted_by, granted_at, expires_at)
    values (p_org, 'org.demo', false, 'Gerçek ofis: demo şeridi kapalı (konsol)', (select auth.uid()), now(), null)
    on conflict (organization_id, feature_key) do update
      set enabled = false, reason = excluded.reason, granted_by = excluded.granted_by, granted_at = excluded.granted_at, expires_at = null;
  else
    delete from public.org_feature_grants g where g.organization_id = p_org and g.feature_key = 'org.demo' and not g.enabled;
  end if;
  perform public.log_security_event(p_org, case when p_real then 'organization.real_office_marked' else 'organization.real_office_unmarked' end,
    (select auth.uid()), 'organization', p_org::text, null, '{}'::jsonb, null);
  return 'changed';
end;
$$;

revoke all on function public.platform_set_real_office(uuid, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.platform_set_real_office(uuid, text, boolean) to authenticated;

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not (exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.platform_set_real_office(uuid,text,boolean)')
              and p.prosecdef and p.proconfig @> array['search_path=""']
              and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = '2df4741451f230c4b4f7d7fc7a6392e0')
          and (case when to_regprocedure('public.platform_set_real_office(uuid,text,boolean)') is null then false else
              has_function_privilege('authenticated', to_regprocedure('public.platform_set_real_office(uuid,text,boolean)'), 'execute')
              and not has_function_privilege('anon', to_regprocedure('public.platform_set_real_office(uuid,text,boolean)'), 'execute')
              and not has_function_privilege('service_role', to_regprocedure('public.platform_set_real_office(uuid,text,boolean)'), 'execute')
              and not exists (select 1 from information_schema.routine_privileges where specific_schema = 'public'
                                and routine_name = 'platform_set_real_office' and grantee = 'PUBLIC') end)) then
    raise exception 'KONTROL: fonksiyon ya da yetki beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
