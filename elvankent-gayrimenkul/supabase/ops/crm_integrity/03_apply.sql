-- =============================================================================
-- CRM ve üyelik bütünlüğü (CB) — 3/5 UYGULAMA: supabase/pending/20270615000003_crm_integrity.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Üç fonksiyon tanımı, bir yeni tetikleyici fonksiyonu, dört yeni tetikleyici, bir yetki kısıtı. Hiçbir kayıt değişmez.
-- Tetikleyici kurulumu ilan, talep, randevu, seçki ve üyelik tablolarında kısa süre yazmayı bekletir. Kod sırası serbest.
--   Supabase SQL Editor: dosyanın TAMAMI tek sorgu olarak Run · psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 03_apply.sql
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
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_claim_lead(uuid)')), 'yok') not in ('0224266b6106e16daef94be8b05d96c7', 'e1c83c1143dfc50f79da3054cbe98cde') then
    raise exception 'DUR: crm_claim_lead(uuid) gövdesi incelenen sürümle aynı değil (ön koşul modülü eksik ya da farklı)';
  end if;
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_customer_system_columns_guard()')), 'yok') not in ('dab1655c76bf01abdae3eb3809274ae6', 'a96748e2204d7822ebc8a493ed583124') then
    raise exception 'DUR: crm_customer_system_columns_guard() gövdesi incelenen sürümle aynı değil (ön koşul modülü eksik ya da farklı)';
  end if;
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.organization_members_target_guard()')), 'yok') not in ('25e0889890a805e1fdd52bb5ed8d1cbb', 'b17785073b5bffc8ac183e89e06b367d') then
    raise exception 'DUR: organization_members_target_guard() gövdesi incelenen sürümle aynı değil (ön koşul modülü eksik ya da farklı)';
  end if;
end
$koruma$;

-- ---- 20270615000003_crm_integrity ----------------------------------------------------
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
  v_open boolean;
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
  -- Üstlenme, danışmana bugün GÖREMEDİĞİ bir müşteri kartını açmaz: formdaki telefon / e-posta başka danışmanın müşterisine ait
  -- olabilir (present_request_appointment ile aynı ilke). Kart kilitlenir: denetim ile üstlenme arasında sorumlusu değişemez.
  select (cu.assigned_to is null or cu.assigned_to = v_uid
          or l.organization_id in (select public.crm_all_org_ids())
          or cu.id in (select public.crm_linked_customer_ids())
          or not exists (select 1 from public.organization_members m
                          where m.organization_id = l.organization_id and m.user_id = cu.assigned_to and m.status = 'active'))
    into v_open
    from public.customers cu where cu.id = l.customer_id for update;
  -- Atomik: aynı talebi iki kişi aynı anda alamaz (ikinci güncelleme satır kilidini bekler, koşulu yeniden değerlendirir)
  update public.leads set assigned_to = v_uid
   where id = p_lead and assigned_to is null and deleted_at is null
  returning customer_id into v_customer;
  if v_customer is null then
    raise exception 'already_claimed' using errcode = 'P0001', hint = 'Bu talep başka bir danışman tarafından üstlenildi.';
  end if;
  if not coalesce(v_open, false) then
    -- İşlem geri alınır: talep havuzda sahipsiz kalır; sahip ya da yönetici atar
    raise exception 'customer_assigned' using errcode = 'P0001',
      hint = 'Bu talebin müşterisi başka bir danışmanın sorumluluğunda. Talebi ofis sahibi ya da yönetici atayabilir.';
  end if;
  update public.customers set assigned_to = v_uid where id = v_customer and assigned_to is null and deleted_at is null;
  return jsonb_build_object('lead', p_lead, 'assigned_to', v_uid);
end;
$$;
revoke all on function public.crm_claim_lead(uuid) from public, anon;
grant execute on function public.crm_claim_lead(uuid) to authenticated;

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
  -- Sistem alanları: oturumla yazılan değer YOK SAYILIR (hata vermez; eski istemci çalışır). Onay tarihlerini form ve sunucu yazar.
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.created_by := (select auth.uid());
    new.kvkk_consent_at := null;
    new.marketing_consent_at := null;
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    new.kvkk_consent_at := old.kvkk_consent_at;
    new.marketing_consent_at := old.marketing_consent_at;
  end if;
  return new;
end;
$$;

create or replace function public.record_system_columns_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Sunucu, form ve SECURITY DEFINER işlemler serbest; yalnız oturumla gelen doğrudan yazma düzeltilir (hata vermez)
  if current_user <> 'authenticated' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.created_by := (select auth.uid());
    new.created_at := now();
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  if tg_table_name = 'leads' then
    new.ip_hash := case when tg_op = 'INSERT' then null else old.ip_hash end;
    new.user_agent := case when tg_op = 'INSERT' then null else old.user_agent end;
  elsif tg_table_name = 'collections' then
    new.view_count := case when tg_op = 'INSERT' then 0 else old.view_count end;
    new.last_viewed_at := case when tg_op = 'INSERT' then null else old.last_viewed_at end;
  end if;
  return new;
end;
$$;
revoke all on function public.record_system_columns_guard() from public, anon, authenticated, service_role;

-- Ad ab_: abonelik kilidinden (aa*) sonra, properties_before_write'tan (created_by'ı coalesce eden) önce
drop trigger if exists ab_record_system_columns on public.properties;
create trigger ab_record_system_columns
  before insert on public.properties
  for each row execute function public.record_system_columns_guard();
drop trigger if exists ab_record_system_columns on public.leads;
create trigger ab_record_system_columns
  before insert or update on public.leads
  for each row execute function public.record_system_columns_guard();
drop trigger if exists ab_record_system_columns on public.collections;
create trigger ab_record_system_columns
  before insert or update on public.collections
  for each row execute function public.record_system_columns_guard();
drop trigger if exists ab_record_system_columns on public.appointments;
create trigger ab_record_system_columns
  before insert or update on public.appointments
  for each row execute function public.record_system_columns_guard();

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
    if new.organization_id is distinct from old.organization_id then
      raise exception 'member_organization_immutable' using errcode = '42501',
        hint = 'Üyelik başka bir ofise taşınamaz.';
    end if;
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
  before insert or update of user_id, organization_id on public.organization_members
  for each row execute function public.organization_members_target_guard();

-- Kalıcı silme yalnız crm_purge_customer ile (sahip + onay metni + silme defteri); randevu iptal edilir, silinmez.
-- Uygulamada bu tablolardan oturumla silme yok; zincirleme silme (müşteri / ofis) yabancı anahtarla çalışmayı sürdürür.
revoke delete on table public.customers, public.leads, public.appointments from authenticated;

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_claim_lead(uuid)')) is distinct from 'e1c83c1143dfc50f79da3054cbe98cde'
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_customer_system_columns_guard()')) is distinct from 'a96748e2204d7822ebc8a493ed583124'
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.organization_members_target_guard()')) is distinct from 'b17785073b5bffc8ac183e89e06b367d'
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.record_system_columns_guard()')) is distinct from '4220516fdec54cea97b09311f7d6725a' then
    raise exception 'KONTROL: gövde özetleri beklenen değil; işlem geri alınıyor';
  end if;
  if (select count(*) from pg_trigger t where t.tgname = 'ab_record_system_columns' and t.tgenabled = 'O' and t.tgrelid in (to_regclass('public.properties'), to_regclass('public.leads'), to_regclass('public.collections'), to_regclass('public.appointments'))) <> 4 or (select count(*) from pg_trigger t where t.tgname = 'organization_members_target_guard' and t.tgenabled = 'O' and t.tgrelid = to_regclass('public.organization_members') and pg_get_triggerdef(t.oid) like '%UPDATE OF user_id, organization_id%') <> 1 or (select count(*) from (values ('public.customers'), ('public.leads'), ('public.appointments')) t(ad) where has_table_privilege('authenticated', t.ad, 'delete')) <> 0 then
    raise exception 'KONTROL: tetikleyiciler ya da silme yetkisi beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

select 'CB uygulandı' as sonuc;
