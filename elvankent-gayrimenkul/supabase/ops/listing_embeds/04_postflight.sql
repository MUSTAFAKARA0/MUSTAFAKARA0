-- =============================================================================
-- İlanın videosu ve sanal turu (supabase/pending/20270624000001_listing_embeds.sql) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Beklenen: 1 ve 2 TAMAM; 3 ve 4 BİLGİ (02 çıktısıyla karşılaştırın).
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'İki yeni sütun metin, boş olabilir; ikisinin de biçim kısıtı var' as kontrol, (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('video_ref', 'tour_ref') and data_type = 'text' and is_nullable = 'YES')::text || ' / ' || (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.properties') and c.contype = 'c' and c.convalidated and c.conname in ('properties_video_ref_check', 'properties_tour_ref_check'))::text as deger,
         case when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('video_ref', 'tour_ref') and data_type = 'text' and is_nullable = 'YES') = 2 and (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.properties') and c.contype = 'c' and c.convalidated and c.conname in ('properties_video_ref_check', 'properties_tour_ref_check')) = 2 then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Uygulama rolü okur ve yazar, ziyaretçi yalnız okur',
         (select string_agg(has_column_privilege(r, c.attrelid, c.attnum, y)::text, ' ' order by r, c.attname, y)
            from pg_attribute c, unnest(array['anon', 'authenticated']) r, unnest(array['select', 'update']) y
           where c.attrelid = to_regclass('public.properties') and c.attname in ('video_ref', 'tour_ref')),
         case when (select count(*) = 8 and bool_and(has_column_privilege(r, c.attrelid, c.attnum, y) = (r = 'authenticated' or y = 'select'))
                      from pg_attribute c, unnest(array['anon', 'authenticated']) r, unnest(array['select', 'update']) y
                     where c.attrelid = to_regclass('public.properties') and c.attname in ('video_ref', 'tour_ref')) then 'TAMAM' else 'HATA' end
  union all
  select 3, 'İlan sayısı (toplam / videolu / sanal turlu); toplam 02 ile aynı, ilk uygulamada ötekiler 0', (select x.n from xmltable('/table/row' passing query_to_xml('select count(*)::text || '' / '' || count(to_jsonb(p) ->> ''video_ref'')::text || '' / '' || count(to_jsonb(p) ->> ''tour_ref'')::text as n from public.properties p', false, false, '') columns n text path 'n') x limit 1), 'BİLGİ'
  union all
  select 4, 'karay_schema_version() (değişmemeli)', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ: 01''in 2. satırıyla aynı olmalı'
) kontroller
order by sira;
