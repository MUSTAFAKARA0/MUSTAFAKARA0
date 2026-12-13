-- =============================================================================
-- Etkinlik kaydı bütünlüğü ve talep devri kaydı (supabase/pending/20270115000001_activity_integrity.sql, P2-E, AI) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)' else 'İşaret yok (canlı ya da işaretsiz kopya)' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu?' as durum
  union all
  select 2, 'Şema sürümü — karay_schema_version()  [KAYDET]', coalesce(case when to_regprocedure('public.karay_schema_version()') is null then null else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'fonksiyon yok'),
         case when (to_regprocedure('public.karay_schema_version()') is not null and (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) >= '20261018000001') then 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' else 'DUR: şema sürümü eski' end
  union all
  select 3, 'Ön koşul: P2-C2 (digest_runs) canlıda', (to_regclass('public.digest_runs') is not null)::text,
         case when to_regclass('public.digest_runs') is not null then 'TAMAM' else 'DUR: önce calendar_digest (P2-C2)' end
  union all
  select 4, 'Devir kaydı kurulu mu — zz_lead_assignment_log  [KAYDET]', exists (select 1 from pg_trigger where tgrelid = to_regclass('public.leads') and tgname = 'zz_lead_assignment_log' and not tgisinternal)::text,
         case when exists (select 1 from pg_trigger where tgrelid = to_regclass('public.leads') and tgname = 'zz_lead_assignment_log' and not tgisinternal) then 'BİLGİ: zaten var; 03 yeniden kurar (yürürlük anı korunur)' else 'TAMAM (henüz yok)' end
  union all
  select 5, 'Etkinlik tablosunda istemci güncelleme / silme yetkisi (kapalı olmalı)',
         (has_table_privilege('authenticated', 'public.lead_activities', 'update') or has_table_privilege('authenticated', 'public.lead_activities', 'delete'))::text,
         case when has_table_privilege('authenticated', 'public.lead_activities', 'update') or has_table_privilege('authenticated', 'public.lead_activities', 'delete') then 'DUR: beklenmeyen yetki' else 'TAMAM' end
  union all
  select 6, 'Müşteri / talep / etkinlik sayısı (veri değişmez)', (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text || ' / ' || (select count(*) from public.lead_activities)::text, 'BİLGİ'
  union all
  select 7, 'Çalışma anı bağımlılıkları — etkinlik türü, zaman çizelgesi, paket denetimi', (to_regclass('public.lead_activities') is not null and to_regclass('public.leads') is not null and to_regclass('public.lead_stage_events') is not null
            and to_regprocedure('public.crm_feature_check(uuid,text)') is not null and to_regprocedure('public.crm_customer_timeline(uuid,integer)') is not null
            and exists (select 1 from pg_enum where enumtypid = 'public.lead_activity_kind'::regtype and enumlabel = 'system'))::text, case when (to_regclass('public.lead_activities') is not null and to_regclass('public.leads') is not null and to_regclass('public.lead_stage_events') is not null
            and to_regprocedure('public.crm_feature_check(uuid,text)') is not null and to_regprocedure('public.crm_customer_timeline(uuid,integer)') is not null
            and exists (select 1 from pg_enum where enumtypid = 'public.lead_activity_kind'::regtype and enumlabel = 'system')) then 'TAMAM' else 'DUR: bağımlılık eksik' end
) kontroller
order by sira;
