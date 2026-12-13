-- =============================================================================
-- Müşteri devri tek işlemde — 3/5 UYGULAMA: supabase/pending/20270201000001_customer_assign.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Yalnız bir fonksiyon eklenir; tablo kilidi alınmaz, mevcut veri DEĞİŞMEZ.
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
  if not (to_regclass('public.crm_settings') is not null and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.customers') and tgname = 'ab_crm_scope_guard') and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.leads') and tgname = 'zz_lead_assignment_log')) then
    raise exception 'DUR: ön koşul eksik — önce customer_management ve activity_integrity runbook''ları';
  end if;
end
$koruma$;

-- ---- 20270201000001_customer_assign ------------------------------------------------
create or replace function public.crm_assign_customer(p_customer uuid, p_expected uuid, p_assignee uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_found int;
  v_leads int := 0;
  v_appts int := 0;
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  -- Müşteri: ekranın okuduğu sorumlu (p_expected) hâlâ geçerliyse (RLS: görünmeyen müşteri güncellenmez)
  update public.customers
     set assigned_to = p_assignee
   where id = p_customer
     and assigned_to is not distinct from p_expected;
  get diagnostics v_found = row_count;
  if v_found = 0 then
    -- Görünür ve beklenen sorumlu hâlâ geçerliyse güncellemeyi RLS engelledi: yetki hatası (yanıltıcı "çakışma" değil)
    if exists (select 1 from public.customers where id = p_customer and assigned_to is not distinct from p_expected) then
      raise exception 'forbidden' using errcode = '42501', hint = 'Bu müşterinin sorumlusunu değiştirme yetkiniz yok.';
    end if;
    if exists (select 1 from public.customers where id = p_customer) then
      raise exception 'assignment_conflict' using errcode = 'P0001',
        hint = 'Sorumlu bu arada başka biri tarafından değiştirildi. Sayfayı yenileyip tekrar deneyin.';
    end if;
    raise exception 'customer_not_found' using errcode = 'P0002';
  end if;
  -- Önceki sorumlunun bu müşterideki AÇIK talepleri ve bekleyen randevuları yeni sorumluya geçer (aynı işlem)
  if p_expected is not null and p_expected is distinct from p_assignee then
    update public.leads
       set assigned_to = p_assignee
     where customer_id = p_customer
       and assigned_to = p_expected
       and deleted_at is null
       and status not in ('closed', 'cancelled');
    get diagnostics v_leads = row_count;
    update public.appointments
       set assigned_to = p_assignee
     where customer_id = p_customer
       and assigned_to = p_expected
       and status in ('requested', 'confirmed');
    get diagnostics v_appts = row_count;
  end if;
  return jsonb_build_object('leads', v_leads, 'appointments', v_appts);
end;
$$;

revoke all on function public.crm_assign_customer(uuid, uuid, uuid) from public, anon;
grant execute on function public.crm_assign_customer(uuid, uuid, uuid) to authenticated;

notify pgrst, 'reload schema';

-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not (to_regprocedure('public.crm_assign_customer(uuid,uuid,uuid)') is not null and not (select prosecdef from pg_proc where oid = to_regprocedure('public.crm_assign_customer(uuid,uuid,uuid)')) and has_function_privilege('authenticated', 'public.crm_assign_customer(uuid,uuid,uuid)', 'execute') and not has_function_privilege('anon', 'public.crm_assign_customer(uuid,uuid,uuid)', 'execute') and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_assign_customer(uuid,uuid,uuid)')) is not distinct from 'e2ea784b5bb99135593aa26a7fe16b0c') then
    raise exception 'KONTROL: fonksiyon, gövde özeti ya da yetkiler beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

select (select count(*) from public.customers) as musteri_sayisi, (select count(*) from public.leads) as talep_sayisi;
