-- =============================================================================
-- Atama yetkisi: görme ≠ devretme (AS) — sahip kararı (13.12.2026, karar belgesi "Tümü görünürlüğünde devir")
--
-- Önce: crm_scope_guard, çağıranın crm_all_org_ids() içindeki ofislerinde (sahip / yönetici VE danışman görünürlüğü "Tümü")
-- atamayı kısıtlamıyordu: "Tümü" ofisinde normal danışman yalnız görme hakkıyla başkasının müşterisini / talebini / randevusunu
-- devredebiliyordu. Şimdi: atamayı serbestçe değiştirmek YALNIZ sahip ve yöneticidedir (crm_manager_org_ids). "Tümü" kapsamı
-- yalnız okuma görünürlüğünü belirler (crm_all_org_ids DEĞİŞMEZ; RLS politikaları aynı).
--
-- Değişmeyenler: tanımlayıcı RPC'ler (havuzdan üstlenme, toplu devir, danışman çıkarılınca devir, birleştirme, herkese açık
-- form / otomatik atama) fonksiyon sahibiyle çalışır ve bu kurala girmez; danışmanın açtığı yeni kayıt kendisine atanır;
-- "Tümü" kapsamında danışman havuzdaki (sorumlusuz) kaydı kendine alabilir (önceki doğrudan üstlenme yolu korunur);
-- own / own_pool davranışı aynı. Danışman kendi kaydını havuza bırakamaz (yalnız sahip / yönetici). Mevcut veri değişmez.
--
-- Geri dönüşte crm_scope_guard, supabase/ops/assignment_scope/05_rollback.sql ile P2-A tanımına BİREBİR döner.
-- GERİ DÖNÜŞ:
--   drop function if exists public.crm_manager_org_ids();
-- =============================================================================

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
