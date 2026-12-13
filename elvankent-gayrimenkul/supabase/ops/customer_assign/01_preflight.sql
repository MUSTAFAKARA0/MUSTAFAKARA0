-- =============================================================================
-- Müşteri devri tek işlemde (supabase/pending/20270201000001_customer_assign.sql, P2-F, CA) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)' else 'İşaret yok (canlı ya da işaretsiz kopya)' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu?' as durum
  union all
  select 2, 'Şema sürümü — karay_schema_version()  [KAYDET]', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         case when (to_regprocedure('public.karay_schema_version()') is not null and (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) >= '20261018000001') then 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' else 'DUR: şema sürümü eski' end
  union all
  select 3, 'Ön koşul: P2-A rol kuralı (ab_crm_scope_guard) ve P2-E devir kaydı (zz_lead_assignment_log)', (to_regclass('public.crm_settings') is not null and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.customers') and tgname = 'ab_crm_scope_guard') and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.leads') and tgname = 'zz_lead_assignment_log'))::text,
         case when (to_regclass('public.crm_settings') is not null and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.customers') and tgname = 'ab_crm_scope_guard') and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.leads') and tgname = 'zz_lead_assignment_log')) then 'TAMAM' else 'DUR: önce customer_management ve activity_integrity' end
  union all
  select 4, 'CA uygulanmış mı — crm_assign_customer  [KAYDET]', (to_regprocedure('public.crm_assign_customer(uuid,uuid,uuid)') is not null)::text,
         case when to_regprocedure('public.crm_assign_customer(uuid,uuid,uuid)') is not null then 'BİLGİ: zaten var; 03 yeniden kurar' else 'TAMAM (henüz yok)' end
  union all
  select 5, 'Müşteri / talep / randevu sayısı (veri değişmez)', (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text || ' / ' || (select count(*) from public.appointments)::text, 'BİLGİ'
) kontroller
order by sira;
