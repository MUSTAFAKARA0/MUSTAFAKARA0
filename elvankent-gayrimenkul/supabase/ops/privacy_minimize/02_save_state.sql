-- =============================================================================
-- KVKK veri azaltma (supabase/pending/20270614000005_privacy_minimize.sql, PM) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Özet, etiket ya da adres yazdırmaz; yalnız sayı. 04 ile karşılaştırılır.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET şema sürümü' as ad, case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end as deger
  union all
  select 2, 'KAYDET form olayı sayısı (03 sonrası azalmamalı)', (select count(*) from public.property_events where event_type in ('contact_form', 'appointment_request'))::text
  union all
  select 3, 'KAYDET IP özeti taşıyan form olayı (03 bunların özetini siler)', (select count(*) from public.property_events where event_type in ('contact_form', 'appointment_request') and session_hash is not null)::text
  union all
  select 4, 'KAYDET etiketinde @ olan denetim kaydı (03 bunlara DOKUNMAZ)', (select count(*) from public.audit_logs where actor_label like '%@%' or target_label like '%@%')::text
) durum
order by sira;
