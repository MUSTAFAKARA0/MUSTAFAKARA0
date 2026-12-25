-- =============================================================================
-- İlana isteğe bağlı bilgiler ve satılan / kiralanan ilanın siteden kalkması (supabase/pending/20270620000001_listing_fields.sql, IA) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Yalnız sayı yazar (ofis adı, ilan başlığı ya da kişisel veri yok). 04 ile karşılaştırılır.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET şema sürümü' as ad, case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end as deger
  union all
  select 2, 'KAYDET ilan sayısı (toplam / yayında)', (select x.n from xmltable('/table/row' passing query_to_xml('select count(*)::text || '' / '' || count(*) filter (where status = ''published'' and deleted_at is null)::text as n from public.properties', false, false, '') columns n text path 'n') x limit 1)
  union all
  select 3, 'KAYDET satılmış / kiralanmış ilan (toplam / 3 günü dolmuş / tarihi bilinmeyen)', (select x.n from xmltable('/table/row' passing query_to_xml('select count(*)::text || '' / '' || count(*) filter (where (status_changed_at at time zone ''Europe/Istanbul'')::date + 3 < (now() at time zone ''Europe/Istanbul'')::date)::text || '' / '' || count(*) filter (where status_changed_at is null)::text as n from public.properties where status in (''sold'', ''rented'') and deleted_at is null', false, false, '') columns n text path 'n') x limit 1)
) durum
order by sira;
