-- =============================================================================
-- Yapılandırılmış müşteri talep (arama) kriterleri (supabase/pending/20261222000001_search_criteria.sql, P2-D, SC) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET search_criteria var mı' as ad, (to_regclass('public.search_criteria') is not null)::text as deger
  union all
  select 2, 'KAYDET müşteri / talep sayısı', (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text
  union all
  select 3, 'KAYDET en son müşteri ve talep güncellemesi',
         coalesce((select max(updated_at)::text from public.customers), '—') || ' · ' || coalesce((select max(updated_at)::text from public.leads), '—')
  union all
  select 4, 'KAYDET serbest metin talep alanları dolu talep (bütçe / konum) — korunmalı',
         (select count(*) from public.leads where budget_min is not null or budget_max is not null or desired_location is not null)::text
  union all
  select 5, 'KAYDET şema sürümü',
         case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
