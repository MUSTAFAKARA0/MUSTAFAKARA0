-- =============================================================================
-- Aidat ve depozitonun para birimi (supabase/pending/20270623000001_fee_currency.sql) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Beklenen: 1 ve 2 TAMAM; 3–5 BİLGİ (02 çıktısıyla karşılaştırın).
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'İki yeni sütun: currency_code, boş olamaz, varsayılan TRY' as kontrol, (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('dues_currency', 'deposit_currency') and udt_schema = 'public' and udt_name = 'currency_code' and is_nullable = 'NO' and column_default like '''TRY''::%')::text as deger,
         case when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('dues_currency', 'deposit_currency') and udt_schema = 'public' and udt_name = 'currency_code' and is_nullable = 'NO' and column_default like '''TRY''::%') = 2 then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Uygulama rolü okur ve yazar, ziyaretçi yalnız okur',
         (select string_agg(has_column_privilege(r, c.attrelid, c.attnum, y)::text, ' ' order by r, c.attname, y)
            from pg_attribute c, unnest(array['anon', 'authenticated']) r, unnest(array['select', 'update']) y
           where c.attrelid = to_regclass('public.properties') and c.attname in ('dues_currency', 'deposit_currency')),
         case when (select count(*) = 8 and bool_and(has_column_privilege(r, c.attrelid, c.attnum, y) = (r = 'authenticated' or y = 'select'))
                      from pg_attribute c, unnest(array['anon', 'authenticated']) r, unnest(array['select', 'update']) y
                     where c.attrelid = to_regclass('public.properties') and c.attname in ('dues_currency', 'deposit_currency')) then 'TAMAM' else 'HATA' end
  union all
  select 3, 'İlan sayısı (toplam / aidatı yazılı / depozitosu yazılı) — 02''nin 2. satırıyla aynı olmalı', (select x.n from xmltable('/table/row' passing query_to_xml('select count(*)::text || '' / '' || count(*) filter (where dues is not null)::text || '' / '' || count(*) filter (where deposit is not null)::text as n from public.properties', false, false, '') columns n text path 'n') x limit 1), 'BİLGİ'
  union all
  select 4, '₺ dışında tutar (aidat / depozito); ilk uygulamada 0 / 0', (select x.n from xmltable('/table/row' passing query_to_xml('select count(*) filter (where dues is not null and coalesce(to_jsonb(p) ->> ''dues_currency'', ''TRY'') <> ''TRY'')::text || '' / '' || count(*) filter (where deposit is not null and coalesce(to_jsonb(p) ->> ''deposit_currency'', ''TRY'') <> ''TRY'')::text as n from public.properties p', false, false, '') columns n text path 'n') x limit 1), 'BİLGİ'
  union all
  select 5, 'karay_schema_version() (değişmemeli)', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ: 01''in 2. satırıyla aynı olmalı'
) kontroller
order by sira;
