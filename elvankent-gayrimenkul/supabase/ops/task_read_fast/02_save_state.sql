-- =============================================================================
-- Görev okuma politikası: müşteri koşulu küme olarak (supabase/pending/20270614000010_task_read_fast.sql, TQ) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Uygulamadan ÖNCE ve geri dönüşten ÖNCE çalıştırın; çıktıyı saklayın. Veri değişmez.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET tasks_read koşulu' as ad, coalesce((select p.qual from pg_policies p where p.schemaname = 'public' and p.tablename = 'tasks' and p.policyname = 'tasks_read'), 'yok') as deger
  union all
  select 2, 'KAYDET görev / görev geçmişi sayısı', (select count(*) from public.tasks)::text || ' / ' || (select count(*) from public.task_events)::text
  union all
  select 3, 'KAYDET şema sürümü', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
