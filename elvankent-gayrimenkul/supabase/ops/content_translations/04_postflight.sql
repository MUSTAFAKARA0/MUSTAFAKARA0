-- =============================================================================
-- Ofis içeriğinin İngilizcesi (20270617000001_content_translations.sql, CT) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f 04_postflight.sql
-- Beklenen: 1–4 TAMAM; 5, 02'nin 1. satırıyla AYNI; 6 uygulama anında 0.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Tablo var, satır güvenliği açık' as kontrol,
         coalesce((select c.relrowsecurity::text from pg_class c where c.oid = to_regclass('public.content_translations')), 'yok') as deger,
         case when exists (select 1 from pg_class c where c.oid = to_regclass('public.content_translations') and c.relrowsecurity) then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Politikalar: okuma ve yazma',
         coalesce((select string_agg(polname, ', ' order by polname) from pg_policy where polrelid = to_regclass('public.content_translations')), 'yok'),
         case when (select string_agg(polname, ', ' order by polname) from pg_policy where polrelid = to_regclass('public.content_translations')) = 'content_translations_read, content_translations_write'
              then 'TAMAM' else 'HATA' end
  union all
  select 3, 'Yetkiler: anonim yalnız okur (yazan kişi sütunu hariç)',
         (exists (select 1 from pg_class c where c.oid = to_regclass('public.content_translations') and not has_table_privilege('anon', c.oid, 'insert') and not has_table_privilege('anon', c.oid, 'update') and not has_table_privilege('anon', c.oid, 'delete') and not has_table_privilege('anon', c.oid, 'truncate')
              and not has_column_privilege('anon', c.oid, 'updated_by', 'select') and has_column_privilege('anon', c.oid, 'fields', 'select')
              and has_table_privilege('authenticated', c.oid, 'insert') and not has_table_privilege('authenticated', c.oid, 'truncate')))::text,
         case when exists (select 1 from pg_class c where c.oid = to_regclass('public.content_translations') and not has_table_privilege('anon', c.oid, 'insert') and not has_table_privilege('anon', c.oid, 'update') and not has_table_privilege('anon', c.oid, 'delete') and not has_table_privilege('anon', c.oid, 'truncate')
              and not has_column_privilege('anon', c.oid, 'updated_by', 'select') and has_column_privilege('anon', c.oid, 'fields', 'select')
              and has_table_privilege('authenticated', c.oid, 'insert') and not has_table_privilege('authenticated', c.oid, 'truncate')) then 'TAMAM' else 'HATA' end
  union all
  select 4, 'Tetikleyici fonksiyonu: security definer, boş search_path, beklenen gövde; tetikleyici etkin', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.content_translations_before_write()')), 'yok'),
         case when exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.content_translations_before_write()') and p.prosecdef and p.proconfig @> array['search_path=""'])
               and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.content_translations_before_write()')), 'yok') = 'ead87ee372c25a626170d203a33ca9de'
               and exists (select 1 from pg_trigger t where t.tgrelid = to_regclass('public.content_translations') and t.tgname = 'content_translations_before_write' and t.tgenabled = 'O')
              then 'TAMAM' else 'HATA' end
  union all
  select 5, 'İlan / yazı / kurumsal sayfa / bölge sayısı (02 satır 1)', (select count(*) from public.properties)::text || ' / ' || (select count(*) from public.posts)::text || ' / ' || (select count(*) from public.pages)::text || ' / ' || (select count(*) from public.region_pages)::text, 'BİLGİ: değişmemeli'
  union all
  select 6, 'Kayıtlı çeviri sayısı', case when to_regclass('public.content_translations') is null then 'tablo yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.content_translations', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ'
  union all
  select 7, 'karay_schema_version() (değişmemeli)', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ'
) kontroller
order by sira;
