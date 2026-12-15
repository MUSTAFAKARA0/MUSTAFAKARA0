-- =============================================================================
-- Atama yetkisi: görme ≠ devretme — 5/5 GERİ DÖNÜŞ (20270215000001_assignment_scope.sql'i geri alır)
--
-- crm_scope_guard P2-A tanımına (20261209000001_customer_management.sql) BİREBİR döner: "Tümü" görünürlüğündeki danışman yeniden
-- atama değiştirebilir. Hiçbir veri silinmez. crm_manager_org_ids kaldırılır.
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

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
  if new.organization_id in (select public.crm_all_org_ids()) then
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
    raise exception 'assignment_forbidden' using errcode = '42501',
      hint = 'Atamayı yalnız ofis sahibi ya da yöneticisi değiştirebilir. Ortak havuzdaki talebi "Üstlen" ile alın.';
  end if;
  return new;
end;
$$;
revoke all on function public.crm_scope_guard() from public, anon;
grant execute on function public.crm_scope_guard() to authenticated;

drop function if exists public.crm_manager_org_ids();

notify pgrst, 'reload schema';
commit;
