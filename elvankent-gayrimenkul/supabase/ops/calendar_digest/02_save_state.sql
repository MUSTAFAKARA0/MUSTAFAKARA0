-- =============================================================================
-- Takvim ve sabah özeti (supabase/pending/20270105000001_calendar_digest.sql, P2-C2, CD) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET digest_runs var mı' as ad, (to_regclass('public.digest_runs') is not null)::text as deger
  union all
  select 2, 'KAYDET müşteri / talep / randevu / görev sayısı', (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text || ' / ' || (select count(*) from public.appointments)::text
           || ' / ' || coalesce((select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.tasks', false, false, '') columns n text path 'n') x limit 1)::text, '—')
  union all
  select 3, 'KAYDET en son randevu / talep güncellemesi', coalesce((select max(updated_at)::text from public.appointments), '—') || ' · ' || coalesce((select max(updated_at)::text from public.leads), '—')
  union all
  select 4, 'KAYDET paket satırı sayısı (plan_features)', (select count(*) from public.plan_features)::text
  union all
  select 5, 'KAYDET şema sürümü', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
