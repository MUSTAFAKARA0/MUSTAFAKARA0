-- =============================================================================
-- Görevler, Bugün ekranı ve uygulama içi bildirimler (supabase/pending/20261229000001_tasks_today.sql, P2-C1, CT) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET tasks var mı' as ad, (to_regclass('public.tasks') is not null)::text as deger
  union all
  select 2, 'KAYDET müşteri / talep / randevu sayısı',
         (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text || ' / ' || (select count(*) from public.appointments)::text
  union all
  select 3, 'KAYDET en son müşteri / talep / randevu güncellemesi',
         coalesce((select max(updated_at)::text from public.customers), '—') || ' · ' || coalesce((select max(updated_at)::text from public.leads), '—')
           || ' · ' || coalesce((select max(updated_at)::text from public.appointments), '—')
  union all
  select 4, 'KAYDET satış aşaması / aşamalı talep', (select count(*) from public.pipeline_stages)::text || ' / ' || (select count(*) from public.leads where stage_id is not null)::text
  union all
  select 5, 'KAYDET şema sürümü',
         case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
