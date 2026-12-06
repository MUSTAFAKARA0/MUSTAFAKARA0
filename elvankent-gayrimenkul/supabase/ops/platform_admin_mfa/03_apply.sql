-- =============================================================================
-- Platform yöneticisi MFA zorunluluğu — 3/5 UYGULAMA: supabase/pending/20261206000001_platform_admin_mfa.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok (her süper admin hesabında MFA kurulu) · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Veri değiştirmez: platform_settings'e varsayılanı true olan bir sütun ekler, is_super_admin()'i günceller.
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
  if to_regprocedure('public.session_aal()') is null or to_regprocedure('public.user_has_mfa()') is null
     or to_regclass('public.platform_settings') is null then
    raise exception 'DUR: session_aal(), user_has_mfa() ya da platform_settings yok';
  end if;
end
$koruma$;

-- ---- 20261206000001_platform_admin_mfa ----------------------------------------------
alter table public.platform_settings
  add column if not exists require_platform_admin_mfa boolean not null default true;

comment on column public.platform_settings.require_platform_admin_mfa is
  'P1-A: true iken süper admin yetkisi yalnız iki adımlı doğrulanmış (aal2) oturumda geçerlidir. Yalnız SQL Editor ile değişir.';

create or replace function public.platform_settings_mfa_flag_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- İzin listesi: yalnız veritabanı sahibi rolleri (SQL Editor, migration). API rolleri ve bilinmeyen her rol reddedilir.
  if new.require_platform_admin_mfa is distinct from old.require_platform_admin_mfa
     and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'platform_mfa_flag_locked' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists platform_settings_mfa_flag_guard on public.platform_settings;
create trigger platform_settings_mfa_flag_guard
  before update on public.platform_settings
  for each row execute function public.platform_settings_mfa_flag_guard();

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.is_super_admin from public.profiles p where p.id = (select auth.uid())), false)
     and (
       (select public.session_aal()) = 'aal2'
       or (
         not coalesce((select ps.require_platform_admin_mfa from public.platform_settings ps where ps.id), true)
         and not (select public.user_has_mfa())
       )
     );
$$;

create or replace function public.platform_admin_mfa_required()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select ps.require_platform_admin_mfa from public.platform_settings ps where ps.id), true);
$$;

revoke all on function public.platform_admin_mfa_required() from public, anon;
grant execute on function public.platform_admin_mfa_required() to authenticated;
revoke all on function public.platform_settings_mfa_flag_guard() from public, anon, authenticated;
revoke insert, delete, truncate on public.platform_settings from anon, authenticated, service_role;
notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings' and column_name = 'require_platform_admin_mfa')
     or not exists (select 1 from pg_trigger where tgname = 'platform_settings_mfa_flag_guard' and not tgisinternal
                      and tgrelid = to_regclass('public.platform_settings') and tgenabled = 'O')
     or has_table_privilege('service_role', 'public.platform_settings', 'insert')
     or has_table_privilege('service_role', 'public.platform_settings', 'delete')
     or has_table_privilege('authenticated', 'public.platform_settings', 'delete')
     or not has_function_privilege('authenticated', 'public.is_super_admin()', 'execute')
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.is_super_admin()')) is distinct from '2baa7297a315c26d2ec7263cb98d1c5b'
     or to_regprocedure('public.platform_admin_mfa_required()') is null
     or has_function_privilege('anon', 'public.platform_admin_mfa_required()', 'execute')
     or not has_function_privilege('authenticated', 'public.platform_admin_mfa_required()', 'execute') then
    raise exception 'KONTROL: sütun, tetikleyici, is_super_admin() gövdesi ya da yetkiler beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

-- Sonuç (Supabase SQL Editor betiği çalıştırmadan önce tüm ifadeleri denetler: yeni sütun doğrudan anılırsa betik hiç
-- çalışmaz; değer bu yüzden çalışma anında okunur)
select 'require_platform_admin_mfa' as alan,
       coalesce((select x.n from xmltable('/table/row' passing query_to_xml('select require_platform_admin_mfa::text as n from public.platform_settings where id', false, false, '') columns n text path 'n') x limit 1), 'satır yok') as deger;
