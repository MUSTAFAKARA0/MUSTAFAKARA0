-- =============================================================================
-- Ekip daveti: üyelik yalnız davetlinin kabulüyle oluşur — 3/5 UYGULAMA: supabase/pending/20270405000001_member_invites.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- İki tablo (boş), on üç fonksiyon ve organization_members üzerinde iki tetikleyici (koltuk kuralı, doğrudan ekleme
-- kuralı) eklenir. Tetikleyiciler kurulurken tabloya kısa süreli kilit alınır (lock_timeout 3 sn). Mevcut üyelik, hesap ve davet verisi DEĞİŞMEZ.
-- SIRA: önce bu betik, sonra uygulama kodu (eski kod üyeliği doğrudan yazar; bu betikten sonra reddedilir — README).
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
  if not (to_regprocedure('public.invitation_ttl()') is not null and to_regprocedure('public._invitation_account_pending(uuid,text)') is not null and to_regprocedure('public._invitation_attempt_blocked(text)') is not null and to_regprocedure('public._invitation_log_failure(text)') is not null and to_regprocedure('public.org_plan(uuid)') is not null and to_regprocedure('public.org_entitlement_core(uuid)') is not null and to_regprocedure('public.audit_actor_label(uuid)') is not null and to_regprocedure('public.has_org_permission(uuid,text)') is not null and to_regprocedure('public.is_super_admin()') is not null and to_regprocedure('public.set_updated_at()') is not null and to_regprocedure('public.quota_lock()') is not null and to_regclass('public.organization_invitations') is not null and to_regclass('public.role_permissions') is not null and exists (select 1 from pg_trigger t where t.tgname = 'organization_members_target_guard' and t.tgrelid = to_regclass('public.organization_members') and not t.tgisinternal) and exists (select 1 from pg_trigger t where t.tgname = 'organization_members_admin_guard' and t.tgrelid = to_regclass('public.organization_members') and not t.tgisinternal) and exists (select 1 from pg_trigger t where t.tgname = 'aa_quota_lock' and t.tgrelid = to_regclass('public.organization_members') and not t.tgisinternal)) then
    raise exception 'DUR: ön koşul eksik — önce tenant_member_guard, subscription_entitlements ve member_admin_guard runbook''ları';
  end if;
end
$koruma$;

-- ---- 20270405000001_member_invites ------------------------------------------------
create table if not exists public.organization_member_invites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email text not null check (email = lower(email) and char_length(email) between 3 and 254),
  full_name text not null check (char_length(full_name) between 2 and 100),
  role public.org_role not null,
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'revoked', 'expired')),
  expires_at timestamptz not null,
  last_sent_at timestamptz,
  accepted_at timestamptz,
  accepted_user_id uuid references auth.users (id) on delete set null,
  closed_at timestamptz,
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists organization_member_invites_token_idx on public.organization_member_invites (token_hash);
-- Aynı ofis + e-posta için en fazla bir bekleyen davet (eşzamanlı isteklerde de)
create unique index if not exists organization_member_invites_pending_idx
  on public.organization_member_invites (organization_id, email) where status = 'pending';
create index if not exists organization_member_invites_org_idx on public.organization_member_invites (organization_id, created_at desc);

drop trigger if exists organization_member_invites_updated_at on public.organization_member_invites;
create trigger organization_member_invites_updated_at before update on public.organization_member_invites
  for each row execute function public.set_updated_at();

alter table public.organization_member_invites enable row level security;
revoke all on table public.organization_member_invites from public, anon, authenticated;
-- Okuma: yalnız ofiste users.manage yetkisi olan (ve KARAYS süper yöneticisi); token_hash ve kabul eden hesap HİÇ
grant select (id, organization_id, email, full_name, role, status, expires_at, last_sent_at, invited_by, created_at)
  on public.organization_member_invites to authenticated;
drop policy if exists organization_member_invites_select on public.organization_member_invites;
create policy organization_member_invites_select on public.organization_member_invites
  for select to authenticated
  using (public.is_super_admin() or public.has_org_permission(organization_id, 'users.manage'));
-- INSERT / UPDATE / DELETE politikası yok: yalnız aşağıdaki security definer fonksiyonlar yazar

-- Gönderim kaydı: davet e-postası sınırları buradan sayılır (ofis, alıcı, IP). İstemciye tamamen kapalıdır.
create table if not exists public.organization_member_invite_sends (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email text not null,
  -- Alıcının yalın adresi (_member_invite_email_key): alıcı başına sınırlar buradan sayılır
  email_key text not null,
  ip_hash text,
  sent_at timestamptz not null default now()
);
create index if not exists organization_member_invite_sends_email_idx on public.organization_member_invite_sends (email_key, sent_at desc);
create index if not exists organization_member_invite_sends_org_idx on public.organization_member_invite_sends (organization_id, sent_at desc);
create index if not exists organization_member_invite_sends_ip_idx on public.organization_member_invite_sends (ip_hash, sent_at desc) where ip_hash is not null;
alter table public.organization_member_invite_sends enable row level security;
revoke all on table public.organization_member_invite_sends from public, anon, authenticated;
revoke all on sequence public.organization_member_invite_sends_id_seq from public, anon, authenticated;
-- Politika yok: yalnız aşağıdaki security definer fonksiyonlar okur ve yazar

-- Alıcının yalın adresi: küçük harf, "+etiket" atılır; Gmail / Googlemail'de noktalar yok sayılır (aynı posta kutusu).
create or replace function public._member_invite_email_key(p_email text)
returns text
language sql
immutable
security definer
set search_path = ''
as $$
  select case when d in ('gmail.com', 'googlemail.com') then replace(l, '.', '') || '@gmail.com' else l || '@' || d end
    from (select split_part(split_part(lower(btrim(p_email)), '@', 1), '+', 1) as l,
                 rtrim(split_part(lower(btrim(p_email)), '@', 2), '.') as d) x;
$$;
revoke all on function public._member_invite_email_key(text) from public, anon, authenticated, service_role;

-- Gönderim sınırı aşıldı mı: ofis saatte 20 · aynı ofisten aynı alıcıya 24 saatte 3 · bir alıcıya 24 saatte beş BAŞKA
-- ofis gönderdiyse altıncı ofis gönderemez · IP başına saatte 10. Hangi sınırın aşıldığı çağırana söylenmez.
create or replace function public._member_invite_send_blocked(p_org uuid, p_email text, p_ip_hash text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select count(*) from public.organization_member_invite_sends s
           where s.organization_id = p_org and s.sent_at > now() - interval '1 hour') >= 20
      or (select count(*) from public.organization_member_invite_sends s
           where s.organization_id = p_org and s.email_key = public._member_invite_email_key(p_email)
             and s.sent_at > now() - interval '24 hours') >= 3
      or (select count(distinct s.organization_id) from public.organization_member_invite_sends s
           where s.organization_id <> p_org and s.email_key = public._member_invite_email_key(p_email)
             and s.sent_at > now() - interval '24 hours') >= 5
      or (p_ip_hash is not null and
          (select count(*) from public.organization_member_invite_sends s
            where s.ip_hash = left(p_ip_hash, 128) and s.sent_at > now() - interval '1 hour') >= 10);
$$;
revoke all on function public._member_invite_send_blocked(uuid, text, text) from public, anon, authenticated, service_role;

-- İşlemi yapanın ofisteki rolü: aktif ofiste, aktif ve users.manage yetkili üye değilse null
create or replace function public._member_invite_actor_role(p_actor uuid, p_org uuid)
returns public.org_role
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
    from public.organization_members m
    join public.organizations o on o.id = m.organization_id and o.status = 'active'
    join public.role_permissions rp on rp.role = m.role and rp.permission = 'users.manage'
   where m.organization_id = p_org and m.user_id = p_actor and m.status = 'active';
$$;
revoke all on function public._member_invite_actor_role(uuid, uuid) from public, anon, authenticated, service_role;

-- Koltuk: aktif üyeler + bekleyen (süresi dolmamış) davetler plan sınırına ulaştı mı (sınır yoksa false)
create or replace function public._member_invite_seats_full(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select (select count(*) from public.organization_members m where m.organization_id = p_org and m.status = 'active')
         + (select count(*) from public.organization_member_invites i
             where i.organization_id = p_org and i.status = 'pending' and i.expires_at > now())
         >= p.max_users
      from public.org_plan(p_org) p
     where p.max_users is not null
     limit 1), false);
$$;
revoke all on function public._member_invite_seats_full(uuid) from public, anon, authenticated, service_role;

-- Davet aç. Yalnız SUNUCU anahtarıyla çağrılır; işlemi yapan (p_actor) oturumdan gelir, yetkisi burada yeniden doğrulanır.
-- Hesap tablosuna (auth.users) yalnız "bu ofisin üyesi mi" sorusu için bakılır; yanıt hesabın varlığına göre değişmez.
create or replace function public.org_member_invite_create(
  p_actor uuid, p_org uuid, p_email text, p_full_name text, p_role public.org_role, p_token_hash text, p_ip_hash text default null)
returns table (invite_id uuid, invite_email text, invite_expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_role public.org_role;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g'));
  v_inv public.organization_member_invites;
begin
  if p_actor is null or p_org is null or p_role is null or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or v_email ~ '\.$' or char_length(v_email) > 254 or char_length(v_name) not between 2 and 100
     -- Yalın adresin yerel kısmı boş olamaz ("+etiket@…", Gmail'de yalnız nokta): alıcı sınırı tek kovada toplanmasın
     or split_part(public._member_invite_email_key(v_email), '@', 1) = '' then
    raise exception 'invalid_invite' using errcode = '22023';
  end if;
  v_actor_role := public._member_invite_actor_role(p_actor, p_org);
  if v_actor_role is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- Sahip rolüne yalnız bir sahip davet edebilir
  if p_role = 'owner' and v_actor_role <> 'owner' then
    raise exception 'owner_required' using errcode = '42501';
  end if;
  if coalesce((select ps.enforce_subscription_policy from public.platform_settings ps where ps.id), false)
     and not (select e.can_write from public.org_entitlement_core(p_org) e) then
    raise exception 'subscription_restricted' using errcode = 'P0001';
  end if;
  -- Üye ekleme ile aynı kilit: koltuk sayımı eşzamanlı davet ve kabul karşısında tutarlı kalır
  perform pg_advisory_xact_lock(hashtextextended('karay.quota:organization_members:' || p_org::text, 0));
  -- Zaten bu ofisin üyesi (aktif ya da devre dışı): ekip listesinde görünen bilgi
  if exists (select 1 from public.organization_members m join auth.users u on u.id = m.user_id
              where m.organization_id = p_org and lower(u.email) = v_email) then
    raise exception 'member_exists' using errcode = 'P0001';
  end if;
  update public.organization_member_invites i
     set status = 'expired', closed_at = now()
   where i.organization_id = p_org and i.email = v_email and i.status = 'pending' and i.expires_at <= now();
  if exists (select 1 from public.organization_member_invites i
              where i.organization_id = p_org and i.email = v_email and i.status = 'pending') then
    raise exception 'invite_exists' using errcode = 'P0001';
  end if;
  -- Kötüye kullanım sınırları (ofis, alıcı, IP); yeniden gönderimler dahil
  if public._member_invite_send_blocked(p_org, v_email, p_ip_hash) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  if public._member_invite_seats_full(p_org) then
    raise exception 'plan_limit_users' using errcode = 'P0001';
  end if;

  -- last_sent_at sunucu e-postayı GERÇEKTEN gönderdikten sonra yazılır
  insert into public.organization_member_invites (organization_id, email, full_name, role, token_hash, expires_at, invited_by)
  values (p_org, v_email, v_name, p_role, p_token_hash, now() + public.invitation_ttl(), p_actor)
  returning * into v_inv;
  insert into public.organization_member_invite_sends (organization_id, email, email_key, ip_hash)
  values (p_org, v_email, public._member_invite_email_key(v_email), left(p_ip_hash, 128));
  insert into public.audit_logs (organization_id, actor_id, actor_label, action, target_type, target_id, target_label, metadata, ip_hash)
  values (p_org, p_actor, public.audit_actor_label(p_actor), 'member_invite.sent', 'member_invite', v_inv.id::text, v_email,
          jsonb_build_object('role', v_inv.role, 'resent', false), left(p_ip_hash, 128));
  return query select v_inv.id, v_inv.email, v_inv.expires_at;
exception when unique_violation then
  -- Eşzamanlı ikinci istek: tek bekleyen davet kuralı
  raise exception 'invite_exists' using errcode = 'P0001';
end;
$$;
revoke all on function public.org_member_invite_create(uuid, uuid, text, text, public.org_role, text, text) from public, anon, authenticated;
grant execute on function public.org_member_invite_create(uuid, uuid, text, text, public.org_role, text, text) to service_role;

-- Daveti yeniden gönder: token ve süre YENİLENİR (eski bağlantı geçersiz olur); süresi dolmuş bekleyen davet de
-- yenilenebilir (koltuk yeniden sınanır). Sorumluluk yeniden gönderene geçer.
create or replace function public.org_member_invite_resend(p_actor uuid, p_org uuid, p_invite uuid, p_token_hash text, p_ip_hash text default null)
returns table (invite_id uuid, invite_email text, invite_expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_role public.org_role;
  v_inv public.organization_member_invites;
begin
  if p_actor is null or p_org is null or p_invite is null or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_invite' using errcode = '22023';
  end if;
  v_actor_role := public._member_invite_actor_role(p_actor, p_org);
  if v_actor_role is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('karay.quota:organization_members:' || p_org::text, 0));
  select * into v_inv from public.organization_member_invites i
   where i.id = p_invite and i.organization_id = p_org and i.status = 'pending'
     for update;
  if v_inv.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_inv.role = 'owner' and v_actor_role <> 'owner' then
    raise exception 'owner_required' using errcode = '42501';
  end if;
  -- Yönetici, başka birinin açtığı yönetici davetini yönetemez (yönetici → yönetici kuralı)
  if v_inv.role = 'admin' and v_actor_role = 'admin' and v_inv.invited_by is distinct from p_actor then
    raise exception 'admin_peer_forbidden' using errcode = '42501';
  end if;
  if coalesce((select ps.enforce_subscription_policy from public.platform_settings ps where ps.id), false)
     and not (select e.can_write from public.org_entitlement_core(p_org) e) then
    raise exception 'subscription_restricted' using errcode = 'P0001';
  end if;
  if public._member_invite_send_blocked(p_org, v_inv.email, p_ip_hash) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  -- Süresi dolmuş davet koltuk ayırmıyordu: yenilenirken koltuk yeniden sınanır
  if v_inv.expires_at <= now() and public._member_invite_seats_full(p_org) then
    raise exception 'plan_limit_users' using errcode = 'P0001';
  end if;
  update public.organization_member_invites i
     set token_hash = p_token_hash, expires_at = now() + public.invitation_ttl(), last_sent_at = null, invited_by = p_actor
   where i.id = v_inv.id
   returning * into v_inv;
  insert into public.organization_member_invite_sends (organization_id, email, email_key, ip_hash)
  values (p_org, v_inv.email, public._member_invite_email_key(v_inv.email), left(p_ip_hash, 128));
  insert into public.audit_logs (organization_id, actor_id, actor_label, action, target_type, target_id, target_label, metadata, ip_hash)
  values (p_org, p_actor, public.audit_actor_label(p_actor), 'member_invite.sent', 'member_invite', v_inv.id::text, v_inv.email,
          jsonb_build_object('role', v_inv.role, 'resent', true), left(p_ip_hash, 128));
  return query select v_inv.id, v_inv.email, v_inv.expires_at;
end;
$$;
revoke all on function public.org_member_invite_resend(uuid, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.org_member_invite_resend(uuid, uuid, uuid, text, text) to service_role;

create or replace function public.org_member_invite_mark_sent(p_invite uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.organization_member_invites i set last_sent_at = now() where i.id = p_invite and i.status = 'pending';
$$;
revoke all on function public.org_member_invite_mark_sent(uuid) from public, anon, authenticated;
grant execute on function public.org_member_invite_mark_sent(uuid) to service_role;

-- Daveti iptal et (bağlantı hemen geçersiz olur, koltuk boşalır)
create or replace function public.org_member_invite_revoke(p_actor uuid, p_org uuid, p_invite uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_role public.org_role;
  v_inv public.organization_member_invites;
begin
  if p_actor is null or p_org is null or p_invite is null then
    raise exception 'invalid_invite' using errcode = '22023';
  end if;
  v_actor_role := public._member_invite_actor_role(p_actor, p_org);
  if v_actor_role is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_inv from public.organization_member_invites i
   where i.id = p_invite and i.organization_id = p_org and i.status = 'pending'
     for update;
  if v_inv.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_inv.role = 'owner' and v_actor_role <> 'owner' then
    raise exception 'owner_required' using errcode = '42501';
  end if;
  if v_inv.role = 'admin' and v_actor_role = 'admin' and v_inv.invited_by is distinct from p_actor then
    raise exception 'admin_peer_forbidden' using errcode = '42501';
  end if;
  update public.organization_member_invites i set status = 'revoked', closed_at = now() where i.id = v_inv.id;
  insert into public.audit_logs (organization_id, actor_id, actor_label, action, target_type, target_id, target_label, metadata)
  values (p_org, p_actor, public.audit_actor_label(p_actor), 'member_invite.revoked', 'member_invite', v_inv.id::text, v_inv.email,
          jsonb_build_object('role', v_inv.role));
end;
$$;
revoke all on function public.org_member_invite_revoke(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.org_member_invite_revoke(uuid, uuid, uuid) to service_role;

-- Bağlantıdaki davet (kabul ekranı). Geçersiz durumların hepsi AYNI yanıtı alır; "mode" davetliye (bağlantının sahibine)
-- şifre belirleyeceğini mi yoksa mevcut şifresiyle onaylayacağını mı söyler; account_id yalnız sunucuya döner (fonksiyon
-- yalnız sunucu anahtarıyla çağrılır). Bulunamayan token burada kayda geçmez: sunucu aynı token'ı sahip daveti olarak da
-- dener ve başarısız denemeyi o yol kaydeder.
create or replace function public.member_invite_lookup(p_token_hash text, p_ip_hash text default null)
returns table (result text, organization_name text, invite_email text, invite_full_name text, invite_role public.org_role,
               invite_expires_at timestamptz, mode text, account_id uuid, acceptable boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_inv public.organization_member_invites;
  v_org text;
  v_user uuid;
begin
  if public._invitation_attempt_blocked(p_ip_hash) then
    return query select 'rate_limited'::text, null::text, null::text, null::text, null::public.org_role, null::timestamptz, null::text, null::uuid, null::boolean;
    return;
  end if;
  if p_token_hash ~ '^[0-9a-f]{64}$' then
    select i.* into v_inv from public.organization_member_invites i
     where i.token_hash = p_token_hash and i.status = 'pending' and i.expires_at > now();
  end if;
  if v_inv.id is not null then
    select o.name into v_org from public.organizations o where o.id = v_inv.organization_id and o.status = 'active';
  end if;
  if v_inv.id is null or v_org is null
     or public._member_invite_actor_role(v_inv.invited_by, v_inv.organization_id) is null
     or (v_inv.role = 'owner' and public._member_invite_actor_role(v_inv.invited_by, v_inv.organization_id) <> 'owner') then
    return query select 'invalid'::text, null::text, null::text, null::text, null::public.org_role, null::timestamptz, null::text, null::uuid, null::boolean;
    return;
  end if;
  select u.id into v_user from auth.users u where lower(u.email) = v_inv.email and u.deleted_at is null limit 1;
  return query select 'ok'::text, v_org, v_inv.email, v_inv.full_name, v_inv.role, v_inv.expires_at,
    case when v_user is null or public._invitation_account_pending(v_user, v_inv.email) then 'create' else 'signin' end, v_user,
    -- Sunucu, kabul edilemeyecek hesaba (başka ofis / platform hesabı) dokunmadan önce durabilsin
    not (exists (select 1 from public.profiles p where p.id = v_user and p.is_super_admin)
         or exists (select 1 from public.organization_members m where m.user_id = v_user and m.organization_id <> v_inv.organization_id));
end;
$$;
revoke all on function public.member_invite_lookup(text, text) from public, anon, authenticated;
grant execute on function public.member_invite_lookup(text, text) to service_role;

-- Daveti kabul et: üyelik BURADA oluşur. p_user, sunucunun kimliğini doğruladığı hesaptır (yeni açılan hesap ya da
-- şifresiyle giriş yapan mevcut hesap); e-postası davetle aynı olmalıdır. Davet satırı kilitlenir: tek kullanım.
-- Hesabın doğrulanmış iki adımlı doğrulaması varsa sunucu kodu da doğrulamış olmalıdır (p_aal2); aksi hâlde mfa_required.
create or replace function public.member_invite_accept(p_token_hash text, p_user uuid, p_ip_hash text default null, p_aal2 boolean default false)
returns table (result text, invite_id uuid, organization_id uuid, invite_email text, invite_role public.org_role)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.organization_member_invites;
  v_email text;
  v_inviter_role public.org_role;
  v_org uuid;
begin
  if public._invitation_attempt_blocked(p_ip_hash) then
    return query select 'rate_limited'::text, null::uuid, null::uuid, null::text, null::public.org_role;
    return;
  end if;
  if p_user is not null and p_token_hash ~ '^[0-9a-f]{64}$' then
    -- Kilit sırası yeniden gönderimle aynı: önce ofisin koltuk kilidi, sonra davet satırı (kilitlenme olmasın)
    select i.organization_id into v_org from public.organization_member_invites i where i.token_hash = p_token_hash;
    if v_org is not null then
      perform pg_advisory_xact_lock(hashtextextended('karay.quota:organization_members:' || v_org::text, 0));
    end if;
    select i.* into v_inv from public.organization_member_invites i
     where i.token_hash = p_token_hash and i.status = 'pending' and i.expires_at > now()
       for update;
  end if;
  if v_inv.id is not null then
    v_inviter_role := public._member_invite_actor_role(v_inv.invited_by, v_inv.organization_id);
    select lower(u.email) into v_email from auth.users u
     where u.id = p_user and u.deleted_at is null and (u.banned_until is null or u.banned_until < now());
  end if;
  if v_inv.id is null or v_inviter_role is null or (v_inv.role = 'owner' and v_inviter_role <> 'owner')
     or v_email is distinct from v_inv.email then
    perform public._invitation_log_failure(p_ip_hash);
    return query select 'invalid'::text, null::uuid, null::uuid, null::text, null::public.org_role;
    return;
  end if;
  -- İki adımlı doğrulaması kurulu hesap: şifre tek başına yetmez (sunucu kodu doğrulayıp p_aal2 = true gönderir)
  if not coalesce(p_aal2, false)
     and exists (select 1 from auth.mfa_factors f where f.user_id = p_user and f.status = 'verified') then
    return query select 'mfa_required'::text, v_inv.id, null::uuid, null::text, null::public.org_role;
    return;
  end if;
  -- Başka ofise bağlı ya da KARAYS platform hesabı (organization_members_target_guard ile aynı kural); davet bekler
  if exists (select 1 from public.profiles p where p.id = p_user and p.is_super_admin)
     or exists (select 1 from public.organization_members m
                 where m.user_id = p_user and m.organization_id <> v_inv.organization_id) then
    return query select 'unavailable'::text, v_inv.id, null::uuid, null::text, null::public.org_role;
    return;
  end if;
  if exists (select 1 from public.organization_members m where m.user_id = p_user and m.organization_id = v_inv.organization_id) then
    update public.organization_member_invites i set status = 'revoked', closed_at = now() where i.id = v_inv.id;
    return query select 'already_member'::text, v_inv.id, null::uuid, null::text, null::public.org_role;
    return;
  end if;
  begin
    -- Önce davet kapanır (ayırdığı koltuk üyeliğe geçer: koltuk kuralı bu daveti artık saymaz), sonra üyelik yazılır.
    -- Üyelik reddedilirse blok geri alınır ve davet beklemeye döner.
    update public.organization_member_invites i
       set status = 'accepted', accepted_at = now(), accepted_user_id = p_user
     where i.id = v_inv.id;
    insert into public.organization_members (organization_id, user_id, role, status, created_by)
    values (v_inv.organization_id, p_user, v_inv.role, 'active', v_inv.invited_by);
  exception when others then
    -- Plan sınırı (organization_members_guard) ve abonelik kuralı (aa0_entitlement_guard): davet bekler
    if sqlerrm like '%plan_limit_users%' then
      return query select 'plan_limit'::text, v_inv.id, null::uuid, null::text, null::public.org_role;
      return;
    elsif sqlerrm like '%subscription_restricted%' then
      return query select 'restricted'::text, v_inv.id, null::uuid, null::text, null::public.org_role;
      return;
    end if;
    raise;
  end;
  insert into public.audit_logs (organization_id, actor_id, actor_label, action, target_type, target_id, target_label, metadata, ip_hash)
  values (v_inv.organization_id, p_user, public.audit_actor_label(p_user), 'member_invite.accepted', 'member_invite', v_inv.id::text,
          v_inv.email, jsonb_build_object('role', v_inv.role), left(p_ip_hash, 128));
  return query select 'ok'::text, v_inv.id, v_inv.organization_id, v_inv.email, v_inv.role;
end;
$$;
revoke all on function public.member_invite_accept(text, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.member_invite_accept(text, uuid, text, boolean) to service_role;

-- Daveti reddet (davetli): bağlantı geçersiz olur, koltuk boşalır
create or replace function public.member_invite_decline(p_token_hash text, p_ip_hash text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.organization_member_invites;
begin
  if public._invitation_attempt_blocked(p_ip_hash) then
    return 'rate_limited';
  end if;
  if p_token_hash ~ '^[0-9a-f]{64}$' then
    update public.organization_member_invites i
       set status = 'declined', closed_at = now()
     where i.token_hash = p_token_hash and i.status = 'pending' and i.expires_at > now()
     returning * into v_inv;
  end if;
  if v_inv.id is null then
    perform public._invitation_log_failure(p_ip_hash);
    return 'invalid';
  end if;
  insert into public.audit_logs (organization_id, action, target_type, target_id, target_label, metadata, ip_hash)
  values (v_inv.organization_id, 'member_invite.declined', 'member_invite', v_inv.id::text, v_inv.email,
          jsonb_build_object('role', v_inv.role), left(p_ip_hash, 128));
  return 'ok';
end;
$$;
revoke all on function public.member_invite_decline(text, text) from public, anon, authenticated;
grant execute on function public.member_invite_decline(text, text) to service_role;

-- Koltuk kuralı her üyelik yolunda: aktif üye + bekleyen (süresi dolmamış) davet plan sınırını aşamaz. Yeni üye
-- (sistem yolu dahil) ve devre dışı üyenin etkinleştirilmesi, bekleyen davetlerin ayırdığı koltuğu kullanamaz.
-- aa_quota_lock aynı işlemde ofisin koltuk kilidini almıştır (davet açma ve kabul ile aynı kilit): sayım atomiktir.
create or replace function public.organization_members_seat_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active')
     and public._member_invite_seats_full(new.organization_id) then
    raise exception 'plan_limit_users' using errcode = 'P0001',
      hint = 'Planınızın kullanıcı limitine ulaşıldı (bekleyen davetler de koltuk ayırır).';
  end if;
  return new;
end;
$$;
revoke all on function public.organization_members_seat_guard() from public, anon, authenticated, service_role;

drop trigger if exists zy_organization_members_seat_guard on public.organization_members;
create trigger zy_organization_members_seat_guard
  before insert or update on public.organization_members
  for each row execute function public.organization_members_seat_guard();

-- Oturum açmış kullanıcı üyelik satırını doğrudan EKLEYEMEZ: üyelik yalnız davet kabulüyle (member_invite_accept) ya da
-- sistem yollarıyla (ofis açılışı) oluşur. Rol / durum değişikliği ve çıkarma bu kuralın dışındadır.
create or replace function public.organization_members_invite_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Sistem / service_role ve KARAYS süper yöneticisi serbest
  if (select auth.uid()) is null or public.is_super_admin() then
    return new;
  end if;
  raise exception 'member_invite_required' using errcode = '42501',
    hint = 'Ekibe kişi eklemek için davet gönderin; üyelik davet kabul edilince oluşur.';
end;
$$;
revoke all on function public.organization_members_invite_guard() from public, anon, authenticated, service_role;

drop trigger if exists zz_organization_members_invite_guard on public.organization_members;
create trigger zz_organization_members_invite_guard
  before insert on public.organization_members
  for each row execute function public.organization_members_invite_guard();
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not (to_regclass('public.organization_member_invites') is not null and (select relrowsecurity from pg_class where oid = to_regclass('public.organization_member_invites')) and (select count(*) from pg_policy where polrelid = to_regclass('public.organization_member_invites')) = 1 and (select count(*) from pg_policy where polrelid = to_regclass('public.organization_member_invites') and polcmd = 'r') = 1 and not exists (select 1 from (values ('anon'), ('authenticated')) r(rol) cross join (values ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) p(yetki) where has_table_privilege(r.rol, to_regclass('public.organization_member_invites'), p.yetki)) and not has_table_privilege('anon', to_regclass('public.organization_member_invites'), 'SELECT') and not has_table_privilege('authenticated', to_regclass('public.organization_member_invites'), 'SELECT') and has_column_privilege('authenticated', to_regclass('public.organization_member_invites'), 'email', 'SELECT') and not has_column_privilege('authenticated', to_regclass('public.organization_member_invites'), 'token_hash', 'SELECT') and not has_column_privilege('authenticated', to_regclass('public.organization_member_invites'), 'accepted_user_id', 'SELECT') and not has_any_column_privilege('anon', to_regclass('public.organization_member_invites'), 'SELECT') and exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'organization_member_invites_pending_idx' and indexdef like '%UNIQUE%' and indexdef like '%pending%') and to_regprocedure('public._member_invite_actor_role(uuid,uuid)') is not null and (select prosecdef from pg_proc where oid = to_regprocedure('public._member_invite_actor_role(uuid,uuid)')) and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public._member_invite_actor_role(uuid,uuid)')), 'yok') = '71c56c5312a2ab86aec33ef6faeedb50' and not has_function_privilege('anon', to_regprocedure('public._member_invite_actor_role(uuid,uuid)'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public._member_invite_actor_role(uuid,uuid)'), 'execute') and not has_function_privilege('service_role', to_regprocedure('public._member_invite_actor_role(uuid,uuid)'), 'execute') and to_regprocedure('public._member_invite_seats_full(uuid)') is not null and (select prosecdef from pg_proc where oid = to_regprocedure('public._member_invite_seats_full(uuid)')) and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public._member_invite_seats_full(uuid)')), 'yok') = '4a97981a52c2f59c203c9f66570d3a7a' and not has_function_privilege('anon', to_regprocedure('public._member_invite_seats_full(uuid)'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public._member_invite_seats_full(uuid)'), 'execute') and not has_function_privilege('service_role', to_regprocedure('public._member_invite_seats_full(uuid)'), 'execute') and to_regprocedure('public.org_member_invite_create(uuid,uuid,text,text,public.org_role,text,text)') is not null and (select prosecdef from pg_proc where oid = to_regprocedure('public.org_member_invite_create(uuid,uuid,text,text,public.org_role,text,text)')) and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.org_member_invite_create(uuid,uuid,text,text,public.org_role,text,text)')), 'yok') = 'cf5fe2bc3dd11dfd1e77b9f231727f1b' and not has_function_privilege('anon', to_regprocedure('public.org_member_invite_create(uuid,uuid,text,text,public.org_role,text,text)'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.org_member_invite_create(uuid,uuid,text,text,public.org_role,text,text)'), 'execute') and has_function_privilege('service_role', to_regprocedure('public.org_member_invite_create(uuid,uuid,text,text,public.org_role,text,text)'), 'execute') and to_regprocedure('public.org_member_invite_resend(uuid,uuid,uuid,text,text)') is not null and (select prosecdef from pg_proc where oid = to_regprocedure('public.org_member_invite_resend(uuid,uuid,uuid,text,text)')) and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.org_member_invite_resend(uuid,uuid,uuid,text,text)')), 'yok') = '83069ea5f0c8bbafc0ed426329539fe3' and not has_function_privilege('anon', to_regprocedure('public.org_member_invite_resend(uuid,uuid,uuid,text,text)'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.org_member_invite_resend(uuid,uuid,uuid,text,text)'), 'execute') and has_function_privilege('service_role', to_regprocedure('public.org_member_invite_resend(uuid,uuid,uuid,text,text)'), 'execute') and to_regprocedure('public._member_invite_send_blocked(uuid,text,text)') is not null and (select prosecdef from pg_proc where oid = to_regprocedure('public._member_invite_send_blocked(uuid,text,text)')) and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public._member_invite_send_blocked(uuid,text,text)')), 'yok') = '57e645e4f11fe1c90746a7d7464236f7' and not has_function_privilege('anon', to_regprocedure('public._member_invite_send_blocked(uuid,text,text)'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public._member_invite_send_blocked(uuid,text,text)'), 'execute') and not has_function_privilege('service_role', to_regprocedure('public._member_invite_send_blocked(uuid,text,text)'), 'execute') and to_regprocedure('public._member_invite_email_key(text)') is not null and (select prosecdef from pg_proc where oid = to_regprocedure('public._member_invite_email_key(text)')) and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public._member_invite_email_key(text)')), 'yok') = 'c87f75462807b045f5161efc771e1b62' and not has_function_privilege('anon', to_regprocedure('public._member_invite_email_key(text)'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public._member_invite_email_key(text)'), 'execute') and not has_function_privilege('service_role', to_regprocedure('public._member_invite_email_key(text)'), 'execute') and to_regprocedure('public.organization_members_seat_guard()') is not null and (select prosecdef from pg_proc where oid = to_regprocedure('public.organization_members_seat_guard()')) and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.organization_members_seat_guard()')), 'yok') = 'a54f92e5d3da677637c36892b904c84b' and not has_function_privilege('anon', to_regprocedure('public.organization_members_seat_guard()'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.organization_members_seat_guard()'), 'execute') and not has_function_privilege('service_role', to_regprocedure('public.organization_members_seat_guard()'), 'execute') and to_regprocedure('public.org_member_invite_mark_sent(uuid)') is not null and (select prosecdef from pg_proc where oid = to_regprocedure('public.org_member_invite_mark_sent(uuid)')) and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.org_member_invite_mark_sent(uuid)')), 'yok') = 'f51cb1d9d41148a8def31a67ec38e231' and not has_function_privilege('anon', to_regprocedure('public.org_member_invite_mark_sent(uuid)'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.org_member_invite_mark_sent(uuid)'), 'execute') and has_function_privilege('service_role', to_regprocedure('public.org_member_invite_mark_sent(uuid)'), 'execute') and to_regprocedure('public.org_member_invite_revoke(uuid,uuid,uuid)') is not null and (select prosecdef from pg_proc where oid = to_regprocedure('public.org_member_invite_revoke(uuid,uuid,uuid)')) and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.org_member_invite_revoke(uuid,uuid,uuid)')), 'yok') = '175505186635f1a38fda4c7e46fc6779' and not has_function_privilege('anon', to_regprocedure('public.org_member_invite_revoke(uuid,uuid,uuid)'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.org_member_invite_revoke(uuid,uuid,uuid)'), 'execute') and has_function_privilege('service_role', to_regprocedure('public.org_member_invite_revoke(uuid,uuid,uuid)'), 'execute') and to_regprocedure('public.member_invite_lookup(text,text)') is not null and (select prosecdef from pg_proc where oid = to_regprocedure('public.member_invite_lookup(text,text)')) and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.member_invite_lookup(text,text)')), 'yok') = 'c5ea593c19990bd8f36978f3c3230f7d' and not has_function_privilege('anon', to_regprocedure('public.member_invite_lookup(text,text)'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.member_invite_lookup(text,text)'), 'execute') and has_function_privilege('service_role', to_regprocedure('public.member_invite_lookup(text,text)'), 'execute') and to_regprocedure('public.member_invite_accept(text,uuid,text,boolean)') is not null and (select prosecdef from pg_proc where oid = to_regprocedure('public.member_invite_accept(text,uuid,text,boolean)')) and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.member_invite_accept(text,uuid,text,boolean)')), 'yok') = 'b541b70c477929b919ee06d9d0dfabb3' and not has_function_privilege('anon', to_regprocedure('public.member_invite_accept(text,uuid,text,boolean)'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.member_invite_accept(text,uuid,text,boolean)'), 'execute') and has_function_privilege('service_role', to_regprocedure('public.member_invite_accept(text,uuid,text,boolean)'), 'execute') and to_regprocedure('public.member_invite_decline(text,text)') is not null and (select prosecdef from pg_proc where oid = to_regprocedure('public.member_invite_decline(text,text)')) and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.member_invite_decline(text,text)')), 'yok') = 'a0920fc47a6d9342c8e8844d6d24ffd2' and not has_function_privilege('anon', to_regprocedure('public.member_invite_decline(text,text)'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.member_invite_decline(text,text)'), 'execute') and has_function_privilege('service_role', to_regprocedure('public.member_invite_decline(text,text)'), 'execute') and to_regprocedure('public.organization_members_invite_guard()') is not null and (select prosecdef from pg_proc where oid = to_regprocedure('public.organization_members_invite_guard()')) and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.organization_members_invite_guard()')), 'yok') = '58a7fb2caaf04b315b2ce70b1aac0fa2' and not has_function_privilege('anon', to_regprocedure('public.organization_members_invite_guard()'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.organization_members_invite_guard()'), 'execute') and not has_function_privilege('service_role', to_regprocedure('public.organization_members_invite_guard()'), 'execute') and (to_regclass('public.organization_member_invite_sends') is not null and (select relrowsecurity from pg_class where oid = to_regclass('public.organization_member_invite_sends')) and (select count(*) from pg_policy where polrelid = to_regclass('public.organization_member_invite_sends')) = 0 and not exists (select 1 from (values ('anon'), ('authenticated')) r(rol) cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) p(yetki) where has_table_privilege(r.rol, to_regclass('public.organization_member_invite_sends'), p.yetki)) and not has_any_column_privilege('anon', to_regclass('public.organization_member_invite_sends'), 'SELECT') and not has_any_column_privilege('authenticated', to_regclass('public.organization_member_invite_sends'), 'SELECT') and not has_sequence_privilege('anon', 'public.organization_member_invite_sends_id_seq', 'USAGE') and not has_sequence_privilege('authenticated', 'public.organization_member_invite_sends_id_seq', 'USAGE')) and (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_member_invite_email_key', '_member_invite_send_blocked', 'organization_members_seat_guard', '_member_invite_actor_role', '_member_invite_seats_full', 'org_member_invite_create', 'org_member_invite_resend', 'org_member_invite_mark_sent', 'org_member_invite_revoke', 'member_invite_lookup', 'member_invite_accept', 'member_invite_decline', 'organization_members_invite_guard')) = 13 and (select count(*) from pg_trigger t where t.tgname = 'zy_organization_members_seat_guard' and not t.tgisinternal and t.tgrelid = to_regclass('public.organization_members') and t.tgenabled = 'O' and t.tgtype = 23) = 1 and (select count(*) from pg_trigger t where t.tgname = 'zz_organization_members_invite_guard' and not t.tgisinternal and t.tgrelid = to_regclass('public.organization_members') and t.tgenabled = 'O' and t.tgtype = 7) = 1) then
    raise exception 'KONTROL: tablo, politika, yetkiler, fonksiyon özetleri ya da tetikleyici beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

notify pgrst, 'reload schema';
commit;

select (select count(*) from public.organization_members) as uyelik_sayisi, (select count(*) from public.organization_member_invites) as davet_sayisi;
