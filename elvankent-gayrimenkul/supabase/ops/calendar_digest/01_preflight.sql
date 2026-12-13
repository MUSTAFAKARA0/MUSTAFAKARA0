-- =============================================================================
-- Takvim ve sabah özeti (supabase/pending/20270105000001_calendar_digest.sql, P2-C2, CD) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)'
              else 'İşaret yok (canlı ya da işaretsiz kopya)' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu?' as durum
  union all
  select 2, 'Şema sürümü — karay_schema_version()  [KAYDET]',
         coalesce(case when to_regprocedure('public.karay_schema_version()') is null then null else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'fonksiyon yok'),
         case when to_regprocedure('public.karay_schema_version()') is null then 'DUR: karay_schema_version() yok'
              when (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) < '20261018000001' then 'DUR: şema sürümü eski' else 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' end
  union all
  select 3, 'Ön koşul: P2-C1 (tasks) canlıda', (to_regclass('public.tasks') is not null)::text,
         case when to_regclass('public.tasks') is not null then 'TAMAM' else 'DUR: önce tasks_today (P2-C1) runbook''u' end
  union all
  select 4, 'Paket matrisi açık mı (enforce_feature_matrix) — kapalıysa sabah özeti hiçbir pakette açılamaz',
         coalesce((select enforce_feature_matrix::text from public.platform_settings where id), 'yok'),
         case when coalesce((select enforce_feature_matrix from public.platform_settings where id), false) then 'TAMAM' else 'BİLGİ: matris kapalı; özellik açılamaz' end
  union all
  select 5, 'CD uygulanmış mı — digest_runs  [KAYDET]', (to_regclass('public.digest_runs') is not null)::text,
         case when to_regclass('public.digest_runs') is not null then 'BİLGİ: zaten var; 03 yeniden kurar (tercihler korunur)' else 'TAMAM (henüz yok)' end
  union all
  select 6, 'Ad çakışması — digest_prefs başka amaçla var mı', (to_regclass('public.digest_prefs') is not null and to_regclass('public.digest_runs') is null)::text,
         case when to_regclass('public.digest_prefs') is not null and to_regclass('public.digest_runs') is null then 'DUR: digest_prefs adlı başka bir tablo var' else 'TAMAM' end
  union all
  select 7, 'Müşteri / talep / randevu / görev sayısı (veri değişmez)', (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text || ' / ' || (select count(*) from public.appointments)::text
           || ' / ' || coalesce((select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.tasks', false, false, '') columns n text path 'n') x limit 1)::text, '—'), 'BİLGİ'
  union all
  select 8, 'Çalışma anı bağımlılıkları — görev paketi, yerel gün, görünürlük, paket kümesi, e-posta doğrulama sütunu',
         (to_regclass('public.tasks') is not null and to_regprocedure('public.crm_task_org_ids(boolean)') is not null
            and to_regprocedure('public.crm_local_date(timestamp with time zone)') is not null and to_regprocedure('public.has_org_permission(uuid,text)') is not null
            and to_regprocedure('public.crm_all_org_ids()') is not null and to_regprocedure('public.crm_pool_org_ids()') is not null
            and to_regprocedure('public.member_org_ids()') is not null and to_regprocedure('public.org_feature_set_core(uuid)') is not null
            and to_regprocedure('public.org_has_feature_core(uuid,text)') is not null and to_regclass('public.org_feature_grants') is not null
            and exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'email_confirmed_at'))::text, case when (to_regclass('public.tasks') is not null and to_regprocedure('public.crm_task_org_ids(boolean)') is not null
            and to_regprocedure('public.crm_local_date(timestamp with time zone)') is not null and to_regprocedure('public.has_org_permission(uuid,text)') is not null
            and to_regprocedure('public.crm_all_org_ids()') is not null and to_regprocedure('public.crm_pool_org_ids()') is not null
            and to_regprocedure('public.member_org_ids()') is not null and to_regprocedure('public.org_feature_set_core(uuid)') is not null
            and to_regprocedure('public.org_has_feature_core(uuid,text)') is not null and to_regclass('public.org_feature_grants') is not null
            and exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'email_confirmed_at')) then 'TAMAM' else 'DUR: bağımlılık eksik' end
) kontroller
order by sira;
