-- =============================================================================
-- Platform yöneticisi MFA zorunluluğu — 5/5 GERİ DÖNÜŞ (20261206000001_platform_admin_mfa.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). is_super_admin() önce M/20260928000002_stage3_mfa.sql
-- tanımına döner (sütuna bağımlılık kalkar), sonra tetikleyici, fonksiyonlar ve sütun kaldırılır. Veri değişmez.
-- Kurulmuş MFA faktörleri KALIR (Supabase Auth); faktörü olan süper admin eski kuralla yine kod girer.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.is_super_admin from public.profiles p where p.id = (select auth.uid())), false)
     and ((select public.session_aal()) = 'aal2' or not (select public.user_has_mfa()));
$$;

drop trigger if exists platform_settings_mfa_flag_guard on public.platform_settings;
drop function if exists public.platform_settings_mfa_flag_guard();
drop function if exists public.platform_admin_mfa_required();
alter table public.platform_settings drop column if exists require_platform_admin_mfa;
grant insert, delete, truncate on public.platform_settings to anon, authenticated, service_role;
notify pgrst, 'reload schema';

do $kontrol$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings' and column_name = 'require_platform_admin_mfa')
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.is_super_admin()')) is distinct from 'ac5589f83a1ef3dd8beea13f8709ecee' then
    raise exception 'KONTROL: sütun kaldı ya da is_super_admin() eski tanımına dönmedi; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
