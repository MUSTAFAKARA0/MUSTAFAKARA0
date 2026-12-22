-- =============================================================================
-- KVKK: anonimleştirilen müşterinin talep kayıp notu (supabase/pending/20270614000001_lead_note_anonymize.sql, LN) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Kişisel veri okumaz: yalnız sayı ve nesne varlığı.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)' else 'İşaret yok (canlı ya da işaretsiz kopya)' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu?' as durum
  union all
  select 2, 'Şema sürümü — karay_schema_version()  [KAYDET]', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         case when (to_regprocedure('public.karay_schema_version()') is not null and (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) >= '20261018000001') then 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' else 'DUR: şema sürümü en az 20261018000001 olmalı' end
  union all
  select 3, 'Ön koşul: leads.lost_note + leads_stage_guard (P2-B sales_pipeline) ve crm_anonymize_customer (P2-A customer_management)', ((select count(*) from pg_attribute a where a.attrelid = to_regclass('public.leads') and a.attname = 'lost_note' and not a.attisdropped) = 1 and (select count(*) from pg_trigger t where t.tgname = 'leads_stage_guard' and not t.tgisinternal and t.tgrelid = to_regclass('public.leads')) = 1 and to_regprocedure('public.crm_anonymize_customer(uuid)') is not null)::text,
         case when ((select count(*) from pg_attribute a where a.attrelid = to_regclass('public.leads') and a.attname = 'lost_note' and not a.attisdropped) = 1 and (select count(*) from pg_trigger t where t.tgname = 'leads_stage_guard' and not t.tgisinternal and t.tgrelid = to_regclass('public.leads')) = 1 and to_regprocedure('public.crm_anonymize_customer(uuid)') is not null) then 'TAMAM' else 'DUR: önce customer_management ve sales_pipeline uygulanmalı' end
  union all
  select 4, 'LN uygulanmış mı — leads_lost_note_scrub  [KAYDET]', (to_regprocedure('public.leads_lost_note_scrub()') is not null)::text, case when to_regprocedure('public.leads_lost_note_scrub()') is null then 'TAMAM (henüz yok)' else 'BİLGİ: zaten var' end
  union all
  select 5, 'Talep sayısı (veri yalnız anonim müşterinin notunda değişir; sayı değişmez)', (select count(*) from public.leads)::text, 'BİLGİ'
) kontroller
order by sira;
