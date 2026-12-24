-- =============================================================================
-- Konum kayıt türleri (supabase/pending/20270616000004_location_places.sql, KY) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Geri dönüş (05) sonrası çıktı birebir aynı olmalı. Yalnız sayı yazar.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol, case when to_regclass('elvankent_demo.environment') is not null then 'DEMO işareti var' else 'İşaret yok' end as deger, 'BİLGİ: uygulamanın kullandığı proje bu mu?' as durum
  union all
  select 2, 'Şema sürümü', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, case when to_regprocedure('public.karay_schema_version()') is null or (case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end) < '20261018000001' then 'DUR: şema sürümü eski' else 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' end
  union all
  select 3, 'KY uygulanmış mı', (to_regclass('public.missing_neighborhood_reports') is not null)::text, case when to_regclass('public.missing_neighborhood_reports') is not null then 'BİLGİ: zaten uygulanmış; 03 yeniden çalışırsa bir şey değişmez' else 'TAMAM: uygulanmamış' end
  union all
  select 4, 'Konum verisi (KV) uygulanmış', (to_regclass('public.location_data_log') is not null)::text, case when to_regclass('public.location_data_log') is not null then 'TAMAM' else 'DUR: önce location_data runbook''u (KV)' end
  union all
  select 5, 'Ortak listeye yalnız sunucu yazabilir', (not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'neighborhoods' and cmd <> 'SELECT'))::text, case when exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'neighborhoods' and cmd <> 'SELECT') then 'DUR: önce tenant_hardening runbook''u' else 'TAMAM' end
  union all
  select 6, 'İl / ilçe / mahalle sayısı', (select count(*) from public.cities)::text || ' / ' || (select count(*) from public.districts)::text || ' / ' || (select count(*) from public.neighborhoods)::text, 'BİLGİ'
) kontroller
order by sira;
