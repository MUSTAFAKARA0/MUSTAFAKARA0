-- =============================================================================
-- Elle dönem uzatmanın türü ve ödeme bilgisi (UT) — 5/5 GERİ DÖNÜŞ (20270618000001_extension_type.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). Tür, tutar, ödeme tarihi, belge numarası ve düzeltmeler yalnız bu
-- paketin sütun ve tablosundadır: biri bile yazılmışsa DURUR (geri dönüş onları yok ederdi). Türsüz eski uzatmalar etkilenmez.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
declare n bigint := 0;
begin
  if exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'subscription_payment_events' and c.column_name = 'extension_type') then
    lock table public.subscription_payment_events in share row exclusive mode;
    execute 'select count(*) from public.subscription_payment_events where extension_type is not null' into n;
  end if;
  if n > 0 then
    raise exception 'DUR: % elle uzatmanın ödeme bilgisi yazılı; geri dönüş bu kayıtları ve düzeltmelerini silerdi', n;
  end if;
  if to_regprocedure('public.office_payments(uuid)') is not null then
    raise exception 'DUR: önce payment_refund (IK) geri alınır (bu paketin fonksiyonlarını kullanır)';
  end if;
end
$koruma$;

drop policy if exists audit_extension_platform_only on public.audit_logs;
drop policy if exists subscription_payment_events_typed_platform_only on public.subscription_payment_events;
drop trigger if exists subscription_extension_guard on public.subscription_payment_events;
drop table if exists public.subscription_extension_corrections;
drop function if exists public.platform_correct_extension(uuid, integer, text, numeric, date, text, text);
drop function if exists public.platform_extension_history(uuid);
drop function if exists public.extension_payments(uuid);
drop function if exists public.platform_extend_subscription_typed(uuid, timestamptz, text, numeric, date, text, text);
drop function if exists public.extension_payment_check(text, numeric, date, text);
drop function if exists public.extension_text_problem(text);
drop function if exists public.subscription_extension_guard();
grant execute on function public.platform_extend_subscription(uuid, timestamptz, text) to authenticated;
alter table public.subscription_payment_events drop constraint if exists subscription_payment_events_extension_type_check;
alter table public.subscription_payment_events drop column if exists document_no;
alter table public.subscription_payment_events drop column if exists paid_on;
alter table public.subscription_payment_events drop column if exists extension_type;
notify pgrst, 'reload schema';

do $kontrol$
begin
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('platform_extend_subscription_typed', 'platform_correct_extension', 'extension_payments', 'platform_extension_history', 'extension_payment_check', 'extension_text_problem', 'subscription_extension_guard'))
     or exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'subscription_payment_events' and c.column_name = 'extension_type') or to_regclass('public.subscription_extension_corrections') is not null
     or exists (select 1 from pg_policies where schemaname = 'public' and policyname in ('subscription_payment_events_typed_platform_only', 'audit_extension_platform_only'))
     or not has_function_privilege('authenticated', 'public.platform_extend_subscription(uuid,timestamptz,text)', 'execute') then
    raise exception 'KONTROL: fonksiyon, sütun, tablo ya da okuma kuralı kaldı, ya da eski fonksiyonun yetkisi dönmedi; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
