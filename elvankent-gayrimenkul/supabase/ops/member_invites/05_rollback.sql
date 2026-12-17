-- =============================================================================
-- Ekip daveti: üyelik yalnız davetlinin kabulüyle oluşur — 5/5 GERİ DÖNÜŞ (20270405000001_member_invites.sql'i geri alır)
--
-- ÖNCE uygulama kodu geri alınır: yeni kod davet altyapısı olmadan üye EKLEMEZ (kapalı başarısızlık; README). Eski kodla
-- G-4 YENİDEN oluşur: üye ekleme yanıtı hesabın varlığını açığa çıkarır, boştaki hesap onaysız eklenebilir.
-- Davetle oluşmuş ÜYELİKLER SİLİNMEZ. Davet satırları (bekleyenler dahil) tabloyla birlikte silinir: bekleyen ya da
-- geçmiş davet varsa betik DURUR; bilerek devam etmek için aynı oturumda önce şunu çalıştırın:
--   set karay.mi_rollback_force = 'evet';
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
begin
  if to_regclass('public.organization_member_invites') is not null
     and coalesce(current_setting('karay.mi_rollback_force', true), '') <> 'evet'
     and (select x.n from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.organization_member_invites', false, false, '') columns n bigint path 'n') x limit 1) > 0 then
    raise exception 'DUR: ekip daveti kaydı var — geri dönüş davet satırlarını siler (README)';
  end if;
end
$koruma$;

drop trigger if exists zz_organization_members_invite_guard on public.organization_members;
drop function if exists public.organization_members_invite_guard();
drop trigger if exists zy_organization_members_seat_guard on public.organization_members;
drop function if exists public.organization_members_seat_guard();
drop function if exists public.member_invite_decline(text, text);
drop function if exists public.member_invite_accept(text, uuid, text, boolean);
drop function if exists public.member_invite_lookup(text, text);
drop function if exists public.org_member_invite_revoke(uuid, uuid, uuid);
drop function if exists public.org_member_invite_mark_sent(uuid);
drop function if exists public.org_member_invite_resend(uuid, uuid, uuid, text, text);
drop function if exists public.org_member_invite_create(uuid, uuid, text, text, public.org_role, text, text);
drop function if exists public._member_invite_send_blocked(uuid, text, text);
drop function if exists public._member_invite_email_key(text);
drop function if exists public._member_invite_seats_full(uuid);
drop function if exists public._member_invite_actor_role(uuid, uuid);
drop table if exists public.organization_member_invite_sends;
drop table if exists public.organization_member_invites;

do $kontrol$
begin
  if (to_regclass('public.organization_member_invites') is not null or to_regprocedure('public.member_invite_accept(text,uuid,text,boolean)') is not null) or exists (select 1 from pg_trigger t where t.tgname in ('zz_organization_members_invite_guard', 'zy_organization_members_seat_guard') and not t.tgisinternal) or to_regclass('public.organization_member_invite_sends') is not null then
    raise exception 'KONTROL: geri dönüş sonrası davet nesneleri duruyor; işlem geri alınıyor';
  end if;
end
$kontrol$;

notify pgrst, 'reload schema';
commit;
