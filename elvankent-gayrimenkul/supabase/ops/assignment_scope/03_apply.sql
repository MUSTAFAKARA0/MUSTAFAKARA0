-- =============================================================================
-- Atama yetkisi: görme ≠ devretme — 3/5 UYGULAMA: supabase/pending/20270215000001_assignment_scope.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Yalnız iki fonksiyon tanımı değişir (tetikleyiciler aynı fonksiyonu çağırmaya devam eder); tablo kilidi yok; veri DEĞİŞMEZ.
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
  if not ((select count(*) from pg_trigger where tgname = 'ab_crm_scope_guard' and not tgisinternal and tgrelid in (to_regclass('public.customers'), to_regclass('public.leads'), to_regclass('public.appointments'))) = 3 and to_regprocedure('public.crm_all_org_ids()') is not null) then
    raise exception 'DUR: ön koşul eksik — önce customer_management runbook''u';
  end if;
end
$koruma$;

-- ---- 20270215000001_assignment_scope ------------------------------------------------
-- Çağıranın sahip / yönetici olduğu etkin ofisler (yalnız kendi üyeliği; genel amaçlı yetki atlatma değildir)
create or replace function public.crm_manager_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
    from public.organization_members m
   where m.user_id = (select auth.uid())
     and m.status = 'active'
     and m.role in ('owner', 'admin');
$$;
revoke all on function public.crm_manager_org_ids() from public, anon;
grant execute on function public.crm_manager_org_ids() to authenticated;

create or replace function public.crm_scope_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if current_user <> 'authenticated' or v_uid is null then
    return new;
  end if;
  -- Atama serbestliği yalnız sahip / yöneticide ("Tümü" görünürlüğü devretme hakkı vermez)
  if new.organization_id in (select public.crm_manager_org_ids()) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.assigned_to is null then
      new.assigned_to := v_uid;
    elsif new.assigned_to <> v_uid then
      raise exception 'assignment_forbidden' using errcode = '42501',
        hint = 'Kaydı başka bir danışmana yalnız ofis sahibi ya da yöneticisi atayabilir.';
    end if;
  elsif new.assigned_to is distinct from old.assigned_to then
    -- Havuzdan üstlenme korunur: "Tümü" kapsamında danışman sorumlusuz kaydı KENDİNE alabilir (own_pool'da crm_claim_lead)
    if old.assigned_to is null and new.assigned_to = v_uid and new.organization_id in (select public.crm_all_org_ids()) then
      return new;
    end if;
    raise exception 'assignment_forbidden' using errcode = '42501',
      hint = 'Atamayı yalnız ofis sahibi ya da yöneticisi değiştirebilir. Ortak havuzdaki talebi "Üstlen" ile alın.';
  end if;
  return new;
end;
$$;
revoke all on function public.crm_scope_guard() from public, anon;
grant execute on function public.crm_scope_guard() to authenticated;

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not (to_regprocedure('public.crm_manager_org_ids()') is not null and (select prosecdef from pg_proc where oid = to_regprocedure('public.crm_manager_org_ids()')) and not (select prosecdef from pg_proc where oid = to_regprocedure('public.crm_scope_guard()')) and has_function_privilege('authenticated', 'public.crm_manager_org_ids()', 'execute') and not has_function_privilege('anon', 'public.crm_manager_org_ids()', 'execute') and (select count(*) from pg_trigger where tgname = 'ab_crm_scope_guard' and not tgisinternal and tgrelid in (to_regclass('public.customers'), to_regclass('public.leads'), to_regclass('public.appointments'))) = 3 and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_scope_guard()')) is not distinct from '1327ffd1a11dd1bfb476f181e994d383' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_manager_org_ids()')) is not distinct from 'bff1aacd014514e02752847c25a4827a') then
    raise exception 'KONTROL: fonksiyonlar, gövde özetleri, tetikleyiciler ya da yetkiler beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

select (select count(*) from public.customers) as musteri_sayisi, (select count(*) from public.crm_settings where agent_scope = 'all') as tumu_ofis_sayisi;
