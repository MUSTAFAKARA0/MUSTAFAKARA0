-- =============================================================================
-- P2-F · Müşteri sorumlusu değişikliği TEK İŞLEMDE (crm_assign_customer)
--
-- Önceki akış (src/app/actions/admin-customers.ts assignCustomer) üç ayrı istekti: müşteri → açık talepler → bekleyen
-- randevular. İkinci ya da üçüncü istek başarısız olursa müşteri yeni sorumluda, talepler / randevular eski sorumluda
-- kalabiliyordu. Bu fonksiyon üçünü tek veritabanı işleminde yapar: herhangi bir adım hata verirse HİÇBİRİ kalmaz.
--
-- Güvenlik: SECURITY INVOKER. Çağıranın RLS'i, rol kuralı (ab_crm_scope_guard: danışman atamayı değiştiremez), üyelik
-- kuralı (assignee_not_member), abonelik / paket korumaları ve devir kaydı tetikleyicisi (zz_lead_assignment_log) aynen
-- uygulanır; fonksiyon hiçbir kuralı atlamaz, yalnız adımları birleştirir. Yeni tablo yok, mevcut veri değişmez.
-- Eşzamanlılık: müşteri satırı koşullu güncellenir (beklenen sorumlu hâlâ geçerliyse). Aynı anda iki istek gelirse ikincisi
-- satır kilidini bekler, beklenen sorumlu artık geçerli olmadığı için 'assignment_conflict' alır ve hiçbir şeyi değiştirmez.
--
-- GERİ DÖNÜŞ:
--   drop function if exists public.crm_assign_customer(uuid, uuid, uuid);
-- =============================================================================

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
