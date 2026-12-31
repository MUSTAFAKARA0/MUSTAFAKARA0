-- =============================================================================
-- Konsolda "gerçek ofis" işareti (supabase/pending/20270627000001_real_office_console.sql, GO) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Yalnız sayı yazar (kurum adı, kimlik ya da kişisel veri yok).
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET şema sürümü' as ad, case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end as deger
  union all
  select 2, 'KAYDET GO uygulanmış mı (platform_set_real_office)', (to_regprocedure('public.platform_set_real_office(uuid,text,boolean)') is not null)::text
  union all
  select 3, 'KAYDET gerçek ofis işareti sayısı', case when to_regclass('public.org_feature_grants') is null then 'tablo yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.org_feature_grants where feature_key = ''org.demo'' and not enabled', false, false, '') columns n text path 'n') x limit 1) end
  union all
  select 4, 'KAYDET kurgusal ofis işareti sayısı', case when to_regclass('public.org_feature_grants') is null then 'tablo yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.org_feature_grants where feature_key = ''org.demo'' and enabled', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
