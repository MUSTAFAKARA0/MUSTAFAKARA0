-- =============================================================================
-- Ekip yönetimi: yönetici başka yöneticiyi yönetemez (MG) — G-3
--
-- Önce: organization_members_guard yalnız SAHİP satırlarını koruyordu. RLS (members_update / members_delete) yalnız
-- "users.manage" iznine bakar; yönetici (admin) rolü bu izni taşıdığı için bir yönetici, başka bir yöneticinin rolünü
-- düşürebiliyor, onu devre dışı bırakabiliyor ve ofisten çıkarabiliyordu.
-- Şimdi: hedef satır "yönetici" ise rolünü ve durumunu değiştirmek ya da üyeliğini silmek YALNIZ ofis sahibindedir.
--
-- Değişmeyenler: sahip satırlarının korunması, kendi üyeliğini değiştirememe, plan limiti (organization_members_guard);
-- yöneticinin danışman / editör / izleyici üyeleri yönetmesi; sistem ve service_role yolları (ofis açılışı, davet
-- kabulü), KARAYS süper yöneticisi; ofis silinirken zincirleme silme. Sahiplik devri ayrı süreçtir. Mevcut veri değişmez.
--
-- GERİ DÖNÜŞ:
--   drop trigger if exists organization_members_admin_guard on public.organization_members;
--   drop function if exists public.organization_members_admin_guard();
-- =============================================================================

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
