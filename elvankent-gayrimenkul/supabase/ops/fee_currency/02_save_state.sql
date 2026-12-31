-- =============================================================================
-- Aidat ve depozitonun para birimi (supabase/pending/20270623000001_fee_currency.sql) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Yalnız sayı yazar. 04 ile karşılaştırılır; geri dönüşten önce yeniden çalıştırın.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET şema sürümü' as ad, case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end as deger
  union all
  select 2, 'KAYDET ilan sayısı (toplam / aidatı yazılı / depozitosu yazılı)', (select x.n from xmltable('/table/row' passing query_to_xml('select count(*)::text || '' / '' || count(*) filter (where dues is not null)::text || '' / '' || count(*) filter (where deposit is not null)::text as n from public.properties', false, false, '') columns n text path 'n') x limit 1)
  union all
  select 3, 'KAYDET ₺ dışında tutar (aidat / depozito)', (select x.n from xmltable('/table/row' passing query_to_xml('select count(*) filter (where dues is not null and coalesce(to_jsonb(p) ->> ''dues_currency'', ''TRY'') <> ''TRY'')::text || '' / '' || count(*) filter (where deposit is not null and coalesce(to_jsonb(p) ->> ''deposit_currency'', ''TRY'') <> ''TRY'')::text as n from public.properties p', false, false, '') columns n text path 'n') x limit 1)
) durum
order by sira;
