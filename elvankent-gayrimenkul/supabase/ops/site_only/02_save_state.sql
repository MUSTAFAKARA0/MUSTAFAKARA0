-- =============================================================================
-- "Yalnız site ve ilan" kipi (supabase/pending/20270617000001_site_only.sql, SO) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Yalnız sayı yazar (kurum adı, kimlik ya da kişisel veri yok).
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET şema sürümü' as ad, case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end as deger
  union all
  select 2, 'KAYDET SO uygulanmış mı (platform_set_site_only)', (to_regprocedure('public.platform_set_site_only(uuid,boolean)') is not null)::text
  union all
  select 3, 'KAYDET işaretli ofis sayısı', case when to_regclass('public.org_feature_grants') is null then 'tablo yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.org_feature_grants where feature_key = ''org.site_only'' and enabled', false, false, '') columns n text path 'n') x limit 1) end
  union all
  select 4, 'KAYDET ofis hakkı satırı sayısı', (select count(*) from public.org_feature_grants)::text
) durum
order by sira;
