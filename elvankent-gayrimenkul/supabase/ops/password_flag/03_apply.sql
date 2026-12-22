-- =============================================================================
-- Bayrak yalnız sunucuda (G-SEC-11 C-1, PF) — 3/5 UYGULAMA: supabase/pending/20270614000003_password_flag_server_only.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı · bayrağı service_role ile temizleyen
-- uygulama sürümü CANLIDA (önce uygulama, sonra bu betik). Yalnız yetki değişir; fonksiyon gövdesi ve veri değişmez.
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
  if to_regprocedure('public.clear_password_change_required()') is null then
    raise exception 'DUR: clear_password_change_required() yok (20260926000007 eksik)';
  end if;
  if not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.clear_password_change_required()')
                   and p.prosecdef and p.proconfig @> array['search_path=""']
                   and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = 'b3fbb383f5ec90062877ddb05907b54e') then
    raise exception 'DUR: clear_password_change_required() gövdesi / öznitelikleri incelenen sürümle aynı değil';
  end if;
end
$koruma$;

-- ---- 20270614000003_password_flag_server_only ----------------------------------------
revoke execute on function public.clear_password_change_required() from public, anon, authenticated;
grant execute on function public.clear_password_change_required() to service_role;
notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not (
    not has_function_privilege('authenticated', 'public.clear_password_change_required()', 'execute')
    and not has_function_privilege('anon', 'public.clear_password_change_required()', 'execute')
    and has_function_privilege('service_role', 'public.clear_password_change_required()', 'execute')
    and not exists (select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
                     where p.oid = to_regprocedure('public.clear_password_change_required()') and x.grantee = 0)
  ) then
    raise exception 'KONTROL: yetkiler beklenen değil (authenticated / anon / PUBLIC kapalı, service_role açık olmalı); işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
