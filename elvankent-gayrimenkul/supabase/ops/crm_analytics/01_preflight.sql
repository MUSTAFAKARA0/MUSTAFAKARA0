-- =============================================================================
-- CRM analitik (supabase/pending/20270115000002_crm_analytics.sql, P2-E, AN) — 1/5 ÖN KONTROL (KAPI)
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
  select 3, 'Ön koşul: etkinlik bütünlüğü (AI) canlıda', exists (select 1 from pg_trigger where tgrelid = to_regclass('public.lead_activities') and tgname = 'a0_activity_integrity')::text,
         case when exists (select 1 from pg_trigger where tgrelid = to_regclass('public.lead_activities') and tgname = 'a0_activity_integrity') then 'TAMAM' else 'DUR: önce activity_integrity' end
  union all
  select 4, 'Paket matrisi: analitik anahtarları (Satış: Pro + Kurumsal · Ekip / rapor: Kurumsal)',
         (select string_agg(pf.feature_key || ':' || pf.plan_id, ', ' order by pf.feature_key, pf.plan_id) from public.plan_features pf where pf.feature_key in ('analytics.conversion', 'analytics.agent_performance', 'reports.team')),
         case when (select count(*) from public.plan_features where feature_key = 'analytics.conversion' and plan_id in ('profesyonel', 'kurumsal')) = 2
                and (select count(*) from public.plan_features where feature_key in ('analytics.agent_performance', 'reports.team') and plan_id = 'kurumsal') = 2
                and not exists (select 1 from public.plan_features where feature_key in ('analytics.conversion', 'analytics.agent_performance', 'reports.team') and plan_id = 'baslangic')
              then 'TAMAM' else 'DUR: paket matrisi beklenen değil' end
  union all
  select 5, 'AN uygulanmış mı — crm_analytics  [KAYDET]', (to_regprocedure('public.crm_analytics(uuid,date,date,timestamp with time zone,text)') is not null)::text,
         case when to_regprocedure('public.crm_analytics(uuid,date,date,timestamp with time zone,text)') is not null then 'BİLGİ: zaten var; 03 yeniden kurar' else 'TAMAM (henüz yok)' end
  union all
  select 6, 'Paket satırı sayısı (değişmez)', (select count(*) from public.plan_features)::text, 'BİLGİ'
  union all
  select 7, 'Çalışma anı bağımlılıkları — izin, paket kümesi, yerel gün, aşama olayları, görevler, yürürlük anı', (to_regprocedure('public.has_org_permission(uuid,text)') is not null and to_regprocedure('public.org_feature_set(uuid)') is not null
            and to_regprocedure('public.crm_local_date(timestamp with time zone)') is not null and to_regclass('public.lead_stage_events') is not null
            and to_regclass('public.pipeline_stages') is not null and to_regclass('public.tasks') is not null
            and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings' and column_name = 'activity_integrity_since'))::text, case when (to_regprocedure('public.has_org_permission(uuid,text)') is not null and to_regprocedure('public.org_feature_set(uuid)') is not null
            and to_regprocedure('public.crm_local_date(timestamp with time zone)') is not null and to_regclass('public.lead_stage_events') is not null
            and to_regclass('public.pipeline_stages') is not null and to_regclass('public.tasks') is not null
            and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings' and column_name = 'activity_integrity_since')) then 'TAMAM' else 'DUR: bağımlılık eksik' end
) kontroller
order by sira;
