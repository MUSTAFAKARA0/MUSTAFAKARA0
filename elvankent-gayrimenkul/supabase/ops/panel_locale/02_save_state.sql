-- =============================================================================
-- Panel dili (supabase/pending/20270617000002_panel_locale.sql, PD) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f 02_save_state.sql
-- Uygulamadan ÖNCE ve geri dönüşten ÖNCE çalıştırın; çıktıyı saklayın. 3. satır kayıtlı seçimlerin kendisidir (kimlik = dil).
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET profil sayısı' as ad, (select count(*)::text from public.profiles) as deger
  union all
  select 2, 'KAYDET oturum kullanıcısının güncelleyebildiği sütunlar', coalesce((select string_agg(a.attname, ', ' order by a.attname) from pg_attribute a where a.attrelid = to_regclass('public.profiles') and a.attnum > 0 and not a.attisdropped and has_column_privilege('authenticated', a.attrelid, a.attnum, 'update')), 'yok')
  union all
  select 3, 'KAYDET panel dili seçimleri (kişi kimliği = dil)',
         case when (select a.attnum from pg_attribute a where a.attrelid = to_regclass('public.profiles') and a.attname = 'panel_locale' and not a.attisdropped) is null then 'sütun yok'
              else coalesce((select string_agg(x.v, E'\n') from xmltable('/table/row' passing query_to_xml(
                     'select id::text || '' = '' || panel_locale as v from public.profiles where panel_locale is not null order by 1',
                     false, false, '') columns v text path 'v') x), 'yok') end
  union all
  select 4, 'KAYDET şema sürümü', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
