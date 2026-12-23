-- =============================================================================
-- Denemede paket değişikliği (supabase/pending/20270614000007_trial_plan_change.sql, TP) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Yalnız sayı yazar (kurum adı, kimlik ya da kişisel veri yok). 04 ile karşılaştırılır: sayılar değişmemeli.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET şema sürümü' as ad, case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end as deger
  union all
  select 2, 'KAYDET TP uygulanmış mı (platform_change_trial_plan)', (to_regprocedure('public.platform_change_trial_plan(uuid,text,text,timestamptz)') is not null)::text
  union all
  select 3, 'KAYDET abonelik satırı sayısı (durum: sayı)',
         coalesce((select string_agg(s.status::text || ': ' || s.n::text, ', ' order by s.status::text)
                     from (select status, count(*) as n from public.subscriptions group by status) s), 'yok')
) durum
order by sira;
