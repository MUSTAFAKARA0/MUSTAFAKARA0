-- =============================================================================
-- Havale iadesi, dönemi ileri alan yollar ve platform yöneticisinin kimliği (supabase/pending/20270619000001_payment_refund.sql, IK) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Yalnız sayı yazar (ofis adı, kimlik ya da kişisel veri yok). 04 ile karşılaştırılır.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET şema sürümü' as ad, case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end as deger
  union all
  select 2, 'KAYDET ödeme olayı sayısı (toplam / yazanı olan)', (select x.n from xmltable('/table/row' passing query_to_xml('select count(*)::text || '' / '' || count(*) filter (where created_by is not null)::text as n from public.subscription_payment_events', false, false, '') columns n text path 'n') x limit 1)
  union all
  select 3, 'KAYDET iade sayısı (iade / kayıt, düzeltmeler dâhil)', case when to_regclass('public.subscription_extension_refunds') is not null then (select x.n from xmltable('/table/row' passing query_to_xml('select count(distinct refund_id)::text || '' / '' || count(*)::text as n from public.subscription_extension_refunds', false, false, '') columns n text path 'n') x limit 1) else 'tablo yok' end
  union all
  select 4, 'KAYDET işlem kaydı sayısı', (select x.n from xmltable('/table/row' passing query_to_xml('select count(*)::text as n from public.audit_logs', false, false, '') columns n text path 'n') x limit 1)
  union all
  select 5, 'KAYDET yöneticisi ayrı tabloda duran işlem kaydı', case when to_regclass('public.audit_platform_actors') is not null then (select x.n from xmltable('/table/row' passing query_to_xml('select count(*)::text as n from public.audit_platform_actors', false, false, '') columns n text path 'n') x limit 1) else 'tablo yok' end
) durum
order by sira;
