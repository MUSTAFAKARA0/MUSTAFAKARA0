-- =============================================================================
-- Elle dönem uzatmanın türü (UT) — 3/5 UYGULAMA: supabase/pending/20270618000001_extension_type.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı · türü soran konsol sürümü yayında.
-- Eski satırların türü tahmin edilmez; yalnız işlem kaydında türü yazılı olan satırlar doldurulur.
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
  if not coalesce((to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)') is not null and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)')) = '98e91ab873ae9f24fc6204b13de4eb2a'
            and to_regprocedure('public.is_super_admin()') is not null and to_regprocedure('public.session_aal()') is not null
            and to_regprocedure('public.write_audit(uuid,text,text,text,text,jsonb)') is not null and to_regclass('public.audit_logs') is not null
            and to_regclass('public.subscription_payment_events') is not null), false) then
    raise exception 'DUR: önce payment_extension (PX) runbook''u; PX gövdesi incelenen sürüm olmalı';
  end if;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_extend_subscription_typed' and oid is distinct from to_regprocedure('public.platform_extend_subscription_typed(uuid,timestamptz,text,text)')) > 0 then
    raise exception 'DUR: farklı imzalı platform_extend_subscription_typed var — elle incele (01''in 5. satırı)';
  end if;
end
$koruma$;

-- ---- 20270618000001_extension_type ------------------------------------------------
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
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not (exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.platform_extend_subscription_typed(uuid,timestamptz,text,text)') and p.prosecdef and p.proconfig @> array['search_path=""']
                          and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = '52a429b8732b922096e3ffd8a7e0bcdb')
          and exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'subscription_payment_events' and c.column_name = 'extension_type')
          and exists (select 1 from pg_constraint where conrelid = to_regclass('public.subscription_payment_events') and conname = 'subscription_payment_events_extension_type_check'
                          and convalidated and pg_get_constraintdef(oid) like '%bank_transfer%' and pg_get_constraintdef(oid) like '%manual%')) then
    raise exception 'KONTROL: fonksiyon gövdesi (04 ile aynı özet), sütun ya da kısıt beklenen değil; işlem geri alınıyor';
  end if;
  if not (to_regprocedure('public.platform_extend_subscription_typed(uuid,timestamptz,text,text)') is not null and to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)') is not null
                and not has_function_privilege('anon', to_regprocedure('public.platform_extend_subscription_typed(uuid,timestamptz,text,text)'), 'execute') and not has_function_privilege('service_role', to_regprocedure('public.platform_extend_subscription_typed(uuid,timestamptz,text,text)'), 'execute')
                and has_function_privilege('authenticated', to_regprocedure('public.platform_extend_subscription_typed(uuid,timestamptz,text,text)'), 'execute')
                and not has_function_privilege('anon', to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)'), 'execute') and not has_function_privilege('service_role', to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)'), 'execute')
                and not has_function_privilege('authenticated', to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)'), 'execute')
                and not exists (select 1 from information_schema.routine_privileges where specific_schema = 'public' and grantee = 'PUBLIC'
                                  and routine_name in ('platform_extend_subscription', 'platform_extend_subscription_typed'))) then
    raise exception 'KONTROL: yetkiler beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
