-- =============================================================================
-- KVKK veri azaltma (supabase/pending/20270614000005_privacy_minimize.sql, PM) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Kişisel veri yazdırmaz: yalnız nesne varlığı. Çıktı geri dönüş (05) sonrası aynı olmalı. Silinecek özet sayısı 02'dedir.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)' else 'İşaret yok (canlı ya da işaretsiz kopya)' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu?' as durum
  union all
  select 2, 'Şema sürümü — karay_schema_version()  [KAYDET]', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         case when case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end between '20261018000001' and '99999999999999' then 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' else 'DUR: şema sürümü en az 20261018000001 olmalı' end
  union all
  select 3, 'Ön koşul: property_events (event_type, session_hash) ve audit_logs (actor_label, target_label)', ((select count(*) from pg_attribute a where not a.attisdropped
              and ((a.attrelid = to_regclass('public.property_events') and a.attname in ('event_type', 'session_hash'))
                or (a.attrelid = to_regclass('public.audit_logs') and a.attname in ('actor_label', 'target_label')))) = 4)::text,
         case when (select count(*) from pg_attribute a where not a.attisdropped
              and ((a.attrelid = to_regclass('public.property_events') and a.attname in ('event_type', 'session_hash'))
                or (a.attrelid = to_regclass('public.audit_logs') and a.attname in ('actor_label', 'target_label')))) = 4 then 'TAMAM' else 'DUR: gerekli sütun yok (önceki migration''lar eksik)' end
  union all
  select 4, 'PM uygulanmış mı  [KAYDET]', (to_regprocedure('public.property_events_contact_hash_drop()') is not null or to_regprocedure('public.audit_logs_email_mask()') is not null)::text,
         case when to_regprocedure('public.property_events_contact_hash_drop()') is null and to_regprocedure('public.audit_logs_email_mask()') is null then 'TAMAM (henüz yok)' else 'BİLGİ: zaten var; 03 yeniden uygular (zararsız)' end
) kontroller
order by sira;
