-- =============================================================================
-- G-SEC-11 (C-2) · Şifre değişikliği bekleyen oturum veritabanında da ofis verisine erişemez (PG)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya kendiliğinden uygulanmaz; yayın sahibin yazılı onayıyla
-- supabase/ops/password_flag_gate/ runbook'u (01–05) ile yapılır.
--
-- Önce: "şifre değişikliği bekliyor" bayrağı (profiles.password_change_required) yalnız uygulamada denetleniyordu. Bayraklı
--   oturum veri API'sine doğrudan gidince kendi ofisinde, rolünün RLS'de izin verdiği ölçüde okuyup yazabiliyordu.
-- Şimdi: kural, iki adımlı doğrulamada (20260928000002) olduğu gibi RLS'in merkezindeki user_org_ids() fonksiyonundadır:
--   bayrak açıkken boş küme döner. Ofis tablolarının ve depolamanın bütün politikaları, has_org_permission() ve onu kullanan
--   SECURITY DEFINER fonksiyonlar kuralı kendiliğinden uygular. Bayrak jetonda değil tabloda okunduğu için açılınca ve
--   kalkınca bir sonraki istekte geçerlidir (jeton yenilemesi gerekmez).
--   Üyeliğe doğrudan bakan iki yer aynı koşulu ayrıca taşır: set_require_admin_mfa() ve site_configs (yayınlanmamış site
--   taslağı; kısıtlayıcı okuma politikası).
--
-- Bilerek açık kalanlar (Hesabım sayfası ve şifre belirleme bunlarla açılır): kişinin kendi profili (ad, telefon), kendi
--   üyelik satırı, üyesi olduğu ofisin adı / markası / abonelik, özellik ve kurulum durumu (member_org_ids), kendi bildirim ve özet tercihi
--   satırları (müşteri verisi içermez; yalnız tür ve kimlik), kendi favorileri, herkese açık kayıtlar. Şifre değiştirme kimlik
--   sunucusunda (GoTrue) yapılır; bayrağı sunucu anahtarı temizler. Süper yönetici yetkisi (is_super_admin) değişmez.
--
-- Değişmeyenler: tablolar, var olan politikalar, fonksiyon imza ve yetkileri, veri; bayrağı olmayan kullanıcıların davranışı.
-- Bağımlılık: 20260928000002 (iki fonksiyonun önceki tanımı), 20260930000002 (site_configs) ve bekleyen 20270614000003
--   (password_flag) ÖN KOŞULDUR: bayrağı istemci kendisi kaldırabiliyorsa kapı anlamsızdır. Runbook 01 (satır 9) ve 03 denetler.
-- Testler: tests/security/password-flag-db-boundary.test.mjs (PFB-01…).
--
-- GERİ DÖNÜŞ: user_org_ids() ve set_require_admin_mfa() 20260928000002'deki tanımlarına BİREBİR döner
-- (supabase/ops/password_flag_gate/05_rollback.sql); ardından:
--   drop policy if exists "site_configs_password_gate" on public.site_configs;
-- =============================================================================

create or replace function public.user_org_ids(p_permission text default null)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
    from public.organization_members m
    join public.organizations o on o.id = m.organization_id and o.status = 'active'
   where m.user_id = (select auth.uid())
     and m.status = 'active'
     and (
       p_permission is null
       or exists (
         select 1 from public.role_permissions rp
          where rp.role = m.role and rp.permission = p_permission
       )
     )
     and (
       (select public.session_aal()) = 'aal2'
       or (
         not (select public.user_has_mfa())
         and not (o.require_admin_mfa and m.role in ('owner', 'admin'))
       )
     )
     and not exists (
       select 1 from public.profiles pr
        where pr.id = (select auth.uid()) and pr.password_change_required
     );
$$;

create or replace function public.set_require_admin_mfa(p_org uuid, p_value boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.organization_members m
     where m.organization_id = p_org and m.user_id = (select auth.uid())
       and m.status = 'active' and m.role = 'owner'
  ) or exists (
    select 1 from public.profiles pr
     where pr.id = (select auth.uid()) and pr.password_change_required
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if (select public.session_aal()) <> 'aal2' then
    raise exception 'mfa_required' using errcode = 'P0001';
  end if;
  update public.organizations set require_admin_mfa = p_value where id = p_org;
  perform public.write_audit(p_org, 'settings.updated', 'settings', p_org::text, null,
    jsonb_build_object('fields', jsonb_build_array('require_admin_mfa'), 'value', p_value));
end;
$$;

-- Site taslağı: var olan okuma politikası member_org_ids() kullanır. Kısıtlayıcı politika onunla VE'lenir; yayındaki siteyi
-- ziyaretçiye sunan fonksiyonlar tablo sahibiyle okur, etkilenmez.
drop policy if exists "site_configs_password_gate" on public.site_configs;
create policy "site_configs_password_gate" on public.site_configs as restrictive for select to authenticated
  using (not exists (select 1 from public.profiles pr where pr.id = (select auth.uid()) and pr.password_change_required));

notify pgrst, 'reload schema';
