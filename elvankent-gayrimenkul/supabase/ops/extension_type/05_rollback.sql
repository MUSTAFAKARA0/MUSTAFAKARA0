-- =============================================================================
-- Elle dönem uzatmanın türü (UT) — 5/5 GERİ DÖNÜŞ (20270618000001_extension_type.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). Uzatmalar ve işlem kayıtları kalır. Satırdaki tür sütunla birlikte
-- kalkar; aynı tür işlem kaydında durduğu için silme betiği onu okumayı sürdürür ve 03 yeniden çalışınca satıra geri yazılır.
-- İşlem kaydı temizlenmiş (2 yıl) bir tür varsa DURUR: geri dönüş onu yok ederdi.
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
    execute $s$select count(*) from public.subscription_payment_events e where e.extension_type is not null and not exists (
      select 1 from public.audit_logs a where a.organization_id = e.organization_id and a.action = 'subscription.extension_type'
         and a.metadata ->> 'event_id' = e.provider_event_id and a.metadata ->> 'extension_type' = e.extension_type)$s$ into n;
  end if;
  if n > 0 then
    raise exception 'DUR: % uzatmanın türü yalnız satırda yazılı (işlem kaydında karşılığı yok); geri dönüş bu bilgiyi silerdi', n;
  end if;
end
$koruma$;

drop function if exists public.platform_extend_subscription_typed(uuid, timestamptz, text, text);
grant execute on function public.platform_extend_subscription(uuid, timestamptz, text) to authenticated;
alter table public.subscription_payment_events drop constraint if exists subscription_payment_events_extension_type_check;
alter table public.subscription_payment_events drop column if exists extension_type;
notify pgrst, 'reload schema';

do $kontrol$
begin
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_extend_subscription_typed')
     or exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'subscription_payment_events' and c.column_name = 'extension_type')
     or not has_function_privilege('authenticated', 'public.platform_extend_subscription(uuid,timestamptz,text)', 'execute') then
    raise exception 'KONTROL: fonksiyon ya da sütun kaldı, ya da eski fonksiyonun yetkisi dönmedi; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
