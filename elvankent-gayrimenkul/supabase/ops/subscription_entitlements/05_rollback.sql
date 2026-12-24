-- =============================================================================
-- Abonelik ve paket hakları — 5/5 GERİ DÖNÜŞ (20261207000001_subscription_entitlements.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). active_org_ids() önce M/20260926000002 tanımına döner,
-- sonra tetikleyiciler, fonksiyonlar, ödeme olayları tablosu ve ayar sütunları kaldırılır. Abonelik ve iş verisi DEĞİŞMEZ.
-- Dikkat: ödeme olayı kaydı varsa betik DURUR (P2-F); dışa aktarıp karay.se_rollback_force = 'evet' ile geçilir.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
begin
  -- P2-F: ödeme olayları sessizce silinmez. Önce dışa aktarın:
  --   select * from public.subscription_payment_events order by created_at;
  -- Bilinçli geri dönüşte aynı oturumda: set karay.se_rollback_force = 'evet';
  if coalesce(current_setting('karay.se_rollback_force', true), '') <> 'evet'
     and to_regclass('public.subscription_payment_events') is not null and (select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.subscription_payment_events', false, false, '') columns n text path 'n') x limit 1) > 0 then
    raise exception 'DUR: ödeme olayı (subscription_payment_events) kaydı var — önce dışa aktarın (README)';
  end if;
  if exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.active_org_ids()') and p.prosrc like '%site_status%') then
    raise exception 'DUR: önce site_visibility (SD) geri alınır (supabase/ops/site_visibility/05_rollback.sql)';
  end if;
end
$koruma$;

create or replace function public.active_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select o.id from public.organizations o where o.status = 'active';
$$;

-- get_public_collection: J (tenant_hardening) gövdesine döner
create or replace function public.get_public_collection(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_col public.collections;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{32,64}$' then
    return jsonb_build_object('status', 'not_found');
  end if;

  select c.* into v_col
    from public.collections c
    join public.organizations o on o.id = c.organization_id and o.status = 'active'
   where c.token = p_token;

  if v_col.id is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_col.revoked_at is not null then
    return jsonb_build_object('status', 'revoked', 'organization_id', v_col.organization_id);
  end if;
  if v_col.expires_at is not null and v_col.expires_at < now() then
    return jsonb_build_object('status', 'expired', 'organization_id', v_col.organization_id);
  end if;

  update public.collections set view_count = view_count + 1, last_viewed_at = now() where id = v_col.id;

  return jsonb_build_object(
    'status', 'ok',
    'organization_id', v_col.organization_id,
    'title', v_col.title,
    'message', v_col.message,
    'created_at', v_col.created_at,
    'expires_at', v_col.expires_at,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('property_id', i.property_id, 'note', i.note) order by i.sort_order, i.created_at)
        from public.collection_items i
        join public.properties p on p.id = i.property_id and p.organization_id = v_col.organization_id
       where i.collection_id = v_col.id
         and p.status in ('published', 'sold', 'rented') and p.deleted_at is null
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.get_public_collection(text) from public;
grant execute on function public.get_public_collection(text) to anon, authenticated;

drop trigger if exists aa0_entitlement_guard on public.properties;
drop trigger if exists aa0_entitlement_guard on public.organization_members;
drop trigger if exists aa0_entitlement_guard on public.media_assets;
drop trigger if exists aa0_entitlement_guard on public.leads;
drop trigger if exists aa0_entitlement_guard on public.customers;
drop trigger if exists aa0_entitlement_guard on public.appointments;
drop trigger if exists aa0_entitlement_guard on public.collections;
drop trigger if exists aa0_entitlement_guard on public.collection_items;
drop function if exists public.platform_record_payment_event(uuid, text, text, public.payment_event_status, timestamptz, numeric, public.currency_code);
drop function if exists public.public_site_state(uuid);
drop function if exists public.org_entitlement(uuid);
drop function if exists public.entitlement_write_guard();
drop function if exists public.org_entitlement_core(uuid);
drop table if exists public.subscription_payment_events;
drop type if exists public.payment_event_status;
alter table public.platform_settings drop column if exists enforce_subscription_policy;
alter table public.platform_settings drop column if exists paid_grace_days;
alter table public.platform_settings drop column if exists site_suspend_after_days;
notify pgrst, 'reload schema';

do $kontrol$
begin
  if to_regclass('public.subscription_payment_events') is not null
     or exists (select 1 from pg_trigger where tgname = 'aa0_entitlement_guard' and not tgisinternal)
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.get_public_collection(text)')) is distinct from '44f057caf6a185d39963ba58dc515608'
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.active_org_ids()')) is distinct from '28d0e3a4392d74abd9bfb3c2c4f195d7' then
    raise exception 'KONTROL: tablo/tetikleyici kaldı ya da active_org_ids() eski tanımına dönmedi; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
