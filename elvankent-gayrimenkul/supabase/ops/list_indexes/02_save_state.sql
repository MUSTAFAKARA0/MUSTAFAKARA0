-- =============================================================================
-- Liste ve toplam indeksleri (supabase/pending/20270614000009_list_indexes.sql, LX) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Uygulamadan ÖNCE ve geri dönüşten ÖNCE çalıştırın; çıktıyı saklayın. Veri değişmez.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET üç tablodaki indeksler' as ad,
         (select string_agg(indexdef, E'\n' order by tablename, indexname) from pg_indexes where schemaname = 'public' and tablename in ('properties', 'media_assets', 'audit_logs')) as deger
  union all
  select 2, 'KAYDET satır sayısı: ilan · medya · denetim kaydı',
         (select count(*) from public.properties) || ' · ' || (select count(*) from public.media_assets) || ' · ' || (select count(*) from public.audit_logs)
  union all
  select 3, 'KAYDET şema sürümü', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
