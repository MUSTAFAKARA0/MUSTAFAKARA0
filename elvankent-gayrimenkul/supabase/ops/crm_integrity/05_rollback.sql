-- =============================================================================
-- CRM ve üyelik bütünlüğü (CB) — 5/5 GERİ DÖNÜŞ (20270615000003_crm_integrity.sql dosyasını geri alır)
--
-- DİKKAT: geri dönüş, bu paketin kapattığı davranışları GERİ AÇAR (README). Üç fonksiyon önceki tanımına BİREBİR döner.
-- Kayıt silinmez ve değişmez.
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

drop trigger if exists ab_record_system_columns on public.properties;
drop trigger if exists ab_record_system_columns on public.leads;
drop trigger if exists ab_record_system_columns on public.collections;
drop trigger if exists ab_record_system_columns on public.appointments;
drop function if exists public.record_system_columns_guard();

create or replace function public.crm_claim_lead(p_lead uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_customer uuid;
  l public.leads;
  e record;
begin
  select * into l from public.leads x where x.id = p_lead;
  if l.id is null or v_uid is null or not public.has_org_permission(l.organization_id, 'leads.update') then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if public.crm_agent_scope(l.organization_id) <> 'own_pool'
     and l.organization_id not in (select public.crm_all_org_ids()) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if coalesce((select ps.enforce_subscription_policy from public.platform_settings ps where ps.id), false) then
    select * into e from public.org_entitlement_core(l.organization_id);
    if not coalesce(e.can_write, false) then
      raise exception 'subscription_restricted' using errcode = 'P0001',
        hint = 'Abonelik kısıtlı: havuzdan yeni talep üstlenilemez. Mevcut kayıtların devri açıktır.';
    end if;
  end if;
  -- Atomik: aynı talebi iki kişi aynı anda alamaz (ikinci güncelleme satır kilidini bekler, koşulu yeniden değerlendirir)
  update public.leads set assigned_to = v_uid
   where id = p_lead and assigned_to is null and deleted_at is null
  returning customer_id into v_customer;
  if v_customer is null then
    raise exception 'already_claimed' using errcode = 'P0001', hint = 'Bu talep başka bir danışman tarafından üstlenildi.';
  end if;
  update public.customers set assigned_to = v_uid where id = v_customer and assigned_to is null and deleted_at is null;
  return jsonb_build_object('lead', p_lead, 'assigned_to', v_uid);
end;
$$;

create or replace function public.crm_customer_system_columns_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.anonymized_at is not null or new.merged_into is not null then
      raise exception 'forbidden' using errcode = '42501', hint = 'Anonimleştirme ve birleştirme yalnız ilgili işlemle yapılır.';
    end if;
  elsif new.anonymized_at is distinct from old.anonymized_at or new.merged_into is distinct from old.merged_into then
    raise exception 'forbidden' using errcode = '42501', hint = 'Anonimleştirme ve birleştirme yalnız ilgili işlemle yapılır.';
  end if;
  return new;
end;
$$;

create or replace function public.organization_members_target_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Sistem / service_role (ofis açılışı RPC'si, davet kabulü) ve KARAYS süper yöneticisi serbest
  if (select auth.uid()) is null or public.is_super_admin() then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id then
      raise exception 'member_user_immutable' using errcode = '42501',
        hint = 'Üyelik başka bir kişiye devredilemez; kişiyi çıkarıp yenisini ekleyin.';
    end if;
    return new;
  end if;
  if exists (select 1 from public.profiles p where p.id = new.user_id and p.is_super_admin)
     or exists (select 1 from public.organization_members m
                 where m.user_id = new.user_id and m.organization_id <> new.organization_id) then
    raise exception 'member_unavailable' using errcode = '42501',
      hint = 'Bu hesap başka bir ofise bağlı; KARAYS destek ile iletişime geçin.';
  end if;
  return new;
end;
$$;

drop trigger if exists organization_members_target_guard on public.organization_members;
create trigger organization_members_target_guard
  before insert or update of user_id on public.organization_members
  for each row execute function public.organization_members_target_guard();

grant delete on table public.customers, public.leads, public.appointments to authenticated;

do $kontrol$
begin
  if (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_claim_lead(uuid)')) is distinct from '0224266b6106e16daef94be8b05d96c7'
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_customer_system_columns_guard()')) is distinct from 'dab1655c76bf01abdae3eb3809274ae6'
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.organization_members_target_guard()')) is distinct from '25e0889890a805e1fdd52bb5ed8d1cbb' then
    raise exception 'KONTROL: önceki tanımlar beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

notify pgrst, 'reload schema';
commit;
