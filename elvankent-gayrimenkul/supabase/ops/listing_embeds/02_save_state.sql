-- =============================================================================
-- İlanın videosu ve sanal turu (supabase/pending/20270624000001_listing_embeds.sql) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Yalnız sayı yazar. 04 ile karşılaştırılır; geri dönüşten önce yeniden çalıştırın.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET şema sürümü' as ad, case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end as deger
  union all
  select 2, 'KAYDET ilan sayısı (toplam / videolu / sanal turlu)', (select x.n from xmltable('/table/row' passing query_to_xml('select count(*)::text || '' / '' || count(to_jsonb(p) ->> ''video_ref'')::text || '' / '' || count(to_jsonb(p) ->> ''tour_ref'')::text as n from public.properties p', false, false, '') columns n text path 'n') x limit 1)
) durum
order by sira;
