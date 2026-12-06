-- =============================================================================
-- P1-A · Platform yöneticisi (süper admin) için iki adımlı doğrulama (MFA) zorunluluğu (K)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya uygulanmaz. Yayına sahibin yazılı onayı ve
-- supabase/ops/platform_admin_mfa/ betikleriyle alınır. Başka bekleyen dosyaya bağlı değildir.
--
-- Sorun: is_super_admin() (M/20260928000002_stage3_mfa.sql) yalnız MFA faktörü KURULU süper adminden "aal2" (kod girilmiş
-- oturum) ister. Faktörü olmayan bir süper admin hesabının şifresi ele geçirilirse platform yetkisi (tüm kurumlar, planlar,
-- alan adları, KARAY ayarları) doğrudan API ile kullanılabilir; uygulamadaki PLATFORM_ADMIN_MFA_REQUIRED denetimi yalnız
-- arayüz/sunucu eylemindedir ve canlıda tanımlı değildir.
--
-- Bu dosya:
--   1) platform_settings.require_platform_admin_mfa (varsayılan TRUE: güvenli varsayılan). Değeri yalnız veritabanı sahibi
--      (Supabase SQL Editor) değiştirebilir; API ile (süper admin dahil) değiştirilemez (tetikleyici). Acil durum ve
--      yerel E2E ortamı için kapatılabilir; kapatma bir sır değil, bir yapılandırmadır. Tek satırlık tabloya API rolleri
--      (anon/authenticated/service_role) satır ekleyemez, silemez, boşaltamaz (silip yeniden ekleyerek kilidi aşmak kapalı);
--      uygulama bu tabloya yalnız UPDATE ve SELECT yapar.
--   2) is_super_admin(): bayrak AÇIKKEN yalnız aal2 oturumda true. Faktörü olmayan süper admin aal1 oturumla platform
--      yetkisi alamaz; önce faktör kurar (kurulum süper admin yetkisi gerektirmez, Supabase Auth API'sidir).
--      Bayrak KAPALIYKEN davranış öncekiyle birebir aynıdır.
--   3) platform_admin_mfa_required(): uygulamanın "kurulum iste" yönlendirmesi için bayrağı okur (yalnız authenticated).
--   Ofis kullanıcıları (user_org_ids) DEĞİŞMEZ.
--
-- Tekrar çalıştırılabilir. Veri değiştirmez (yeni sütun varsayılanla eklenir).
--
-- GERİ DÖNÜŞ: (05_rollback.sql)
--   is_super_admin(): M/20260928000002_stage3_mfa.sql'deki tanım yeniden uygulanır.
--   drop trigger if exists platform_settings_mfa_flag_guard on public.platform_settings;
--   drop function if exists public.platform_settings_mfa_flag_guard();
--   drop function if exists public.platform_admin_mfa_required();
--   alter table public.platform_settings drop column if exists require_platform_admin_mfa;
--   grant insert, delete, truncate on public.platform_settings to anon, authenticated, service_role (önceki varsayılan yetki)
-- =============================================================================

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
