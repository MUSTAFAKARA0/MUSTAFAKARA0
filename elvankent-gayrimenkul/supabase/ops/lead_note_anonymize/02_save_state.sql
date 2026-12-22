-- =============================================================================
-- KVKK: anonimleştirilen müşterinin talep kayıp notu (supabase/pending/20270614000001_lead_note_anonymize.sql, LN) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Not metni OKUNMAZ; yalnız sayı. 3. satır, 03'ün sileceği not sayısıdır (03 sonrası 04 satır 2 = 0).
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET leads_lost_note_scrub var mı' as ad, (to_regprocedure('public.leads_lost_note_scrub()') is not null)::text as deger
  union all
  select 2, 'KAYDET talep sayısı', (select count(*) from public.leads)::text
  union all
  select 3, 'KAYDET anonim müşterinin notu olan talep sayısı (03 bunları siler)', (select count(*) from public.leads l where l.lost_note is not null and exists (select 1 from public.customers c where c.id = l.customer_id and c.anonymized_at is not null))::text
  union all
  select 4, 'KAYDET şema sürümü', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
