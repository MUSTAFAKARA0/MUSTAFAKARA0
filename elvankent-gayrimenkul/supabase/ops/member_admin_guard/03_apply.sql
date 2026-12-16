-- =============================================================================
-- Ekip yönetimi: yönetici başka yöneticiyi yönetemez — 3/5 UYGULAMA: supabase/pending/20270315000001_member_admin_guard.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Bir fonksiyon ve organization_members üzerinde bir tetikleyici eklenir (kısa süreli tablo kilidi; lock_timeout 3 sn);
-- veri DEĞİŞMEZ.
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
  if not ((select count(*) from pg_trigger t where t.tgname = 'organization_members_guard' and not t.tgisinternal and t.tgrelid = to_regclass('public.organization_members')) = 1 and to_regprocedure('public.is_super_admin()') is not null) then
    raise exception 'DUR: ön koşul eksik — temel üyelik kuralı (organization_members_guard) bulunamadı';
  end if;
end
$koruma$;

-- ---- 20270315000001_member_admin_guard ------------------------------------------------
create or replace function public.organization_members_admin_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  -- Sistem / service_role ve KARAYS süper yöneticisi serbest
  if v_actor is null or public.is_super_admin() then
    return coalesce(new, old);
  end if;
  -- Yalnız BAŞKA bir yöneticinin satırı (sahip satırı ve kişinin kendi satırı organization_members_guard'dadır)
  if old.role <> 'admin' or old.user_id = v_actor then
    return coalesce(new, old);
  end if;
  -- Ofisin kendisi siliniyorsa (zincirleme silme) kural uygulanmaz
  if tg_op = 'DELETE' and not exists (select 1 from public.organizations o where o.id = old.organization_id) then
    return old;
  end if;
  if exists (select 1 from public.organization_members m
              where m.organization_id = old.organization_id and m.user_id = v_actor
                and m.status = 'active' and m.role = 'owner') then
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE' or new.role is distinct from old.role or new.status is distinct from old.status then
    raise exception 'admin_peer_forbidden' using errcode = '42501',
      hint = 'Bir yöneticinin rolünü, durumunu ya da üyeliğini yalnız ofis sahibi değiştirebilir.';
  end if;
  return new;
end;
$$;
revoke all on function public.organization_members_admin_guard() from public, anon, authenticated, service_role;

drop trigger if exists organization_members_admin_guard on public.organization_members;
create trigger organization_members_admin_guard
  before update or delete on public.organization_members
  for each row execute function public.organization_members_admin_guard();
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not (to_regprocedure('public.organization_members_admin_guard()') is not null and (select prosecdef from pg_proc where oid = to_regprocedure('public.organization_members_admin_guard()')) and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.organization_members_admin_guard()')), 'yok') = 'ba9efc9052fb8a51827f559d39006d45' and (select count(*) from pg_trigger t where t.tgname = 'organization_members_admin_guard' and not t.tgisinternal and t.tgrelid = to_regclass('public.organization_members') and t.tgenabled = 'O' and t.tgtype = 27) = 1 and not has_function_privilege('anon', to_regprocedure('public.organization_members_admin_guard()'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.organization_members_admin_guard()'), 'execute')) then
    raise exception 'KONTROL: fonksiyon, gövde özeti, tetikleyici ya da yetkiler beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

select (select count(*) from public.organization_members) as uye_sayisi, (select count(*) from public.organization_members where role = 'admin') as yonetici_sayisi;
