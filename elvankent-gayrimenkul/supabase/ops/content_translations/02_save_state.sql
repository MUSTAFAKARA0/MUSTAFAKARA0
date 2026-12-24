-- =============================================================================
-- Ofis içeriğinin İngilizcesi (20270617000001_content_translations.sql, CT) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f 02_save_state.sql
-- Uygulamadan ÖNCE ve geri dönüşten ÖNCE çalıştırın; çıktıyı saklayın. Geri dönüşten önce 3. satır yazılmış çevirilerin kendisidir.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET ilan / yazı / kurumsal sayfa / bölge sayısı' as ad, (select count(*) from public.properties)::text || ' / ' || (select count(*) from public.posts)::text || ' / ' || (select count(*) from public.pages)::text || ' / ' || (select count(*) from public.region_pages)::text as deger
  union all
  select 2, 'KAYDET kayıtlı çeviri sayısı', case when to_regclass('public.content_translations') is null then 'tablo yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.content_translations', false, false, '') columns n text path 'n') x limit 1) end
  union all
  select 3, 'KAYDET çeviriler (içerik kimliği = alanlar)',
         case when to_regclass('public.content_translations') is null then 'tablo yok'
              else coalesce((select string_agg(x.v, E'\n') from xmltable('/table/row' passing query_to_xml(
                     'select coalesce(property_id, post_id, page_id, region_page_id)::text || '' = '' || fields::text as v from public.content_translations order by 1',
                     false, false, '') columns v text path 'v') x), 'yok') end
  union all
  select 4, 'KAYDET şema sürümü', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
