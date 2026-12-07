-- =============================================================================
-- Satış aşamaları, Kanban ve zaman çizelgesi (supabase/pending/20261215000001_sales_pipeline.sql, P2-B, SP) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET pipeline_stages var mı' as ad, (to_regclass('public.pipeline_stages') is not null)::text as deger
  union all
  select 2, 'KAYDET talep sayısı (toplam / açık / kapalı / iptal)',
         (select count(*) from public.leads)::text || ' / ' || (select count(*) from public.leads l where l.deleted_at is null and l.status in ('new', 'contacted', 'meeting', 'appointment', 'follow_up'))::text || ' / '
           || (select count(*) from public.leads where status = 'closed')::text || ' / ' || (select count(*) from public.leads where status = 'cancelled')::text
  union all
  select 3, 'KAYDET talep durumu dağılımı',
         coalesce((select string_agg(status::text || ':' || n::text, ' · ' order by status) from (select status, count(*) as n from public.leads group by status) x), '—')
  union all
  select 4, 'KAYDET en son talep güncellemesi (updated_at korunmalı)', coalesce((select max(updated_at)::text from public.leads), '—')
  union all
  select 5, 'KAYDET şema sürümü',
         case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
