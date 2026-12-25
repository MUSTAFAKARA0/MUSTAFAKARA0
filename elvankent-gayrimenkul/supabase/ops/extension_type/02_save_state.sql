-- =============================================================================
-- Elle dönem uzatmanın türü (supabase/pending/20270618000001_extension_type.sql, UT) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Yalnız sayı yazar (ofis adı, kimlik ya da kişisel veri yok). 04 ile karşılaştırılır.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET şema sürümü' as ad, case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end as deger
  union all
  select 2, 'KAYDET ödeme olayı sayısı (toplam / elle uzatma)', (select x.n from xmltable('/table/row' passing query_to_xml('select count(*)::text || '' / '' || count(*) filter (where provider = ''manual'' and provider_event_id like ''manual-ext-%'')::text as n from public.subscription_payment_events', false, false, '') columns n text path 'n') x limit 1)
  union all
  select 3, 'KAYDET işlem kaydındaki uzatma türü (ücretsiz / havale); 03 bunları satıra taşır', (select x.n from xmltable('/table/row' passing query_to_xml('select count(*) filter (where metadata ->> ''extension_type'' = ''free'')::text || '' / '' || count(*) filter (where metadata ->> ''extension_type'' = ''bank_transfer'')::text as n from public.audit_logs where action = ''subscription.extension_type''', false, false, '') columns n text path 'n') x limit 1)
  union all
  select 4, 'KAYDET satırdaki tür (ücretsiz / havale / türü seçilmemiş elle uzatma)', case when exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'subscription_payment_events' and c.column_name = 'extension_type') then (select x.n from xmltable('/table/row' passing query_to_xml('select count(*) filter (where extension_type = ''free'')::text || '' / '' || count(*) filter (where extension_type = ''bank_transfer'')::text || '' / '' || count(*) filter (where extension_type is null and provider = ''manual'' and provider_event_id like ''manual-ext-%'')::text as n from public.subscription_payment_events', false, false, '') columns n text path 'n') x limit 1) else 'sütun yok' end
) durum
order by sira;
