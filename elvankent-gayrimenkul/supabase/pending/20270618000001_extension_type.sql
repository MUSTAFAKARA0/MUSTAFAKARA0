-- =============================================================================
-- Elle dönem uzatmanın türü (UT): "ücretsiz" mi, "havaleyle ödendi" mi
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya uygulanmaz. Yayına sahibin yazılı onayı ve
-- supabase/ops/extension_type/ betikleriyle alınır. PX'e (20270607000001_payment_manual_extension.sql) dayanır.
--
-- Sorun: elle uzatma "başarılı ödeme" satırını tutarsız yazar; aynı satır ücretsiz uzatma da olabilir, havale de. Ofis silinirken
-- hangisinin ödeme sayılacağı bilinemez.
--
--   * subscription_payment_events.extension_type: 'free' (ücretsiz) ya da 'bank_transfer' (havaleyle ödendi). Eski satırlar boş
--     kalır; tür TAHMİN EDİLMEZ. Yalnız elle, başarılı satırda dolabilir; ücretsiz satırın tutarı olamaz.
--   * platform_extend_subscription_typed(ofis, dönem sonu, tür, not): tür ZORUNLU. Uzatmayı PX fonksiyonu yapar (yetki, tarih,
--     askıdaki ofis, kilit ve denetim kuralları aynen); tür aynı işlemde satıra ve işlem kaydına
--     ('subscription.extension_type') yazılır. Yazılamazsa uzatma da geri alınır. Tutar alınmaz.
--   * PX fonksiyonunun oturumla çağrılması kapatılır: türsüz yeni uzatma yapılamaz.
--   * Bu dosya uygulanmadan önce konsol türü yalnız işlem kaydına yazar; o kayıtlar burada satıra taşınır (kayıt başına tek
--     tür varsa). Başka mevcut veri güncellenmez.
--
-- Tekrar çalıştırılabilir. PX'in 03'ü sonradan yeniden çalıştırılırsa bu dosya da yeniden çalıştırılır (PX yetkiyi geri açar).
--
-- GERİ DÖNÜŞ: (05_rollback.sql; işlem kaydında karşılığı olmayan tür varsa DURUR)
--   drop function if exists public.platform_extend_subscription_typed(uuid, timestamptz, text, text);
--   grant execute on function public.platform_extend_subscription(uuid, timestamptz, text) to authenticated;
--   alter table public.subscription_payment_events drop constraint if exists subscription_payment_events_extension_type_check;
--   alter table public.subscription_payment_events drop column if exists extension_type;
-- =============================================================================

alter table public.subscription_payment_events
  add column if not exists extension_type text;

comment on column public.subscription_payment_events.extension_type is
  'Elle dönem uzatmanın türü: free (ücretsiz, ödeme sayılmaz) / bank_transfer (havaleyle ödendi). Boş: elle uzatma değil ya da türü seçilmemiş eski satır.';

alter table public.subscription_payment_events drop constraint if exists subscription_payment_events_extension_type_check;
alter table public.subscription_payment_events add constraint subscription_payment_events_extension_type_check
  check (extension_type is null or (extension_type in ('free', 'bank_transfer') and provider = 'manual' and status = 'succeeded'
         and (extension_type = 'bank_transfer' or coalesce(amount, 0) = 0)));

update public.subscription_payment_events e
   set extension_type = k.tur
  from (select a.organization_id, a.metadata ->> 'event_id' as olay, min(a.metadata ->> 'extension_type') as tur
          from public.audit_logs a
         where a.action = 'subscription.extension_type' and a.metadata ->> 'extension_type' in ('free', 'bank_transfer')
         group by 1, 2
        having count(distinct a.metadata ->> 'extension_type') = 1) k
 where e.extension_type is null and e.provider = 'manual' and e.status = 'succeeded' and e.amount is null
   and e.organization_id = k.organization_id and e.provider_event_id = k.olay;

create or replace function public.platform_extend_subscription_typed(
  p_org uuid,
  p_period_end timestamptz,
  p_type text,
  p_note text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
  v_rows integer;
begin
  if not (coalesce((select public.is_super_admin()), false) and (select public.session_aal()) = 'aal2') then
    raise exception 'forbidden' using errcode = '42501',
      hint = 'Dönem uzatma yalnız iki adımlı doğrulanmış platform yöneticisine açıktır.';
  end if;
  if p_type is null or p_type not in ('free', 'bank_transfer') then
    raise exception 'extension_type_required' using errcode = '22023',
      hint = 'Uzatmanın ücretsiz mi, havaleyle mi ödendiği seçilmelidir.';
  end if;
  v_result := public.platform_extend_subscription(p_org, p_period_end, p_note);
  -- Askıdaki ofis: ret PX tarafından denetime yazıldı, satır yok
  if v_result ->> 'result' is distinct from 'applied' then
    return v_result;
  end if;
  update public.subscription_payment_events set extension_type = p_type
   where organization_id = p_org and provider = 'manual' and provider_event_id = v_result ->> 'event_id';
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'extension_not_applied' using errcode = 'P0001', hint = 'Uzatmanın türü yazılamadı; hiçbir kayıt yazılmadı.';
  end if;
  perform public.write_audit(p_org, 'subscription.extension_type', 'subscription', null, null,
    jsonb_build_object('event_id', v_result ->> 'event_id', 'extension_type', p_type));
  return v_result || jsonb_build_object('extension_type', p_type);
end;
$$;

revoke all on function public.platform_extend_subscription_typed(uuid, timestamptz, text, text) from public, anon, authenticated, service_role;
grant execute on function public.platform_extend_subscription_typed(uuid, timestamptz, text, text) to authenticated;
revoke execute on function public.platform_extend_subscription(uuid, timestamptz, text) from authenticated;

notify pgrst, 'reload schema';
