-- =============================================================================
-- Görevler, Bugün ekranı ve uygulama içi bildirimler (supabase/pending/20261229000001_tasks_today.sql, P2-C1, CT) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
with
v as (
  select case when to_regprocedure('public.karay_schema_version()') is null then null
              else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1)
         end as surum
)
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)'
              else 'İşaret yok (canlı ya da işaretsiz kopya)' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu? Vercel''deki NEXT_PUBLIC_SUPABASE_URL ile panelden karşılaştırın' as durum
  union all
  select 2, 'Sunucu / rol', current_database() || ' · PostgreSQL ' || current_setting('server_version') || ' · rol ' || current_user, 'BİLGİ'
  union all
  select 3, 'Şema sürümü — karay_schema_version()  [KAYDET]', coalesce((select surum from v), 'fonksiyon yok'),
         case when (select surum from v) is null then 'DUR: karay_schema_version() yok'
              when (select surum from v) < '20261018000001' then 'DUR: şema sürümü eski'
              when (select surum from v) = '20261018000001' then 'TAMAM (beklenen sürüm; bu betik sürümü DEĞİŞTİRMEZ)'
              else 'BİLGİ: şema daha yeni; bu betik sürümü değiştirmez' end
  union all
  select 4, 'Ön koşul: P2-D (search_criteria), P2-B (pipeline_stages) ve P2-A canlıda',
         (to_regclass('public.search_criteria') is not null and to_regclass('public.pipeline_stages') is not null and to_regprocedure('public.crm_customer_visible(uuid)') is not null)::text,
         case when to_regclass('public.search_criteria') is not null and to_regclass('public.pipeline_stages') is not null and to_regprocedure('public.crm_customer_visible(uuid)') is not null
              then 'TAMAM' else 'DUR: önce search_criteria (P2-D), sales_pipeline (P2-B) ve customer_management (P2-A) runbook''ları' end
  union all
  select 5, 'Ön koşul: P2-0 ve L — feature_write_guard, entitlement_write_guard, entitlement_edit_guard',
         (to_regprocedure('public.feature_write_guard()') is not null and to_regprocedure('public.entitlement_write_guard()') is not null
            and to_regprocedure('public.entitlement_edit_guard()') is not null)::text,
         case when to_regprocedure('public.feature_write_guard()') is not null and to_regprocedure('public.entitlement_write_guard()') is not null
                and to_regprocedure('public.entitlement_edit_guard()') is not null
              then 'TAMAM' else 'DUR: önce feature_matrix ve subscription_entitlements runbook''ları' end
  union all
  select 6, 'Paket matrisinde crm.tasks (Profesyonel ve Kurumsal; Başlangıç YOK)',
         (select string_agg(pf.plan_id, ', ' order by pf.plan_id) from public.plan_features pf where pf.feature_key = 'crm.tasks'),
         case when (select count(*) from public.plan_features where feature_key = 'crm.tasks') = 2
                and not exists (select 1 from public.plan_features where feature_key = 'crm.tasks' and plan_id = 'baslangic')
              then 'TAMAM' else 'DUR: paket matrisi beklenen değil (P2-0 04)' end
  union all
  select 7, 'CT uygulanmış mı — tasks  [KAYDET]', (to_regclass('public.tasks') is not null)::text,
         case when to_regclass('public.tasks') is not null then 'BİLGİ: zaten var; 03 yeniden kurar (mevcut görevler korunur)' else 'TAMAM (henüz yok)' end
  union all
  select 8, 'Ad çakışması — notifications / task_events tablosu başka amaçla var mı',
         (to_regclass('public.notifications') is not null and to_regclass('public.tasks') is null)::text,
         case when to_regclass('public.notifications') is not null and to_regclass('public.tasks') is null then 'DUR: notifications adlı başka bir tablo var' else 'TAMAM' end
  union all
  select 9, 'Müşteri / talep / randevu sayısı (veri değişmez)',
         (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text || ' / ' || (select count(*) from public.appointments)::text, 'BİLGİ'
  union all
  select 10, 'Çalışma anı bağımlılıkları — görünürlük, paket kümesi, abonelik, devir',
         (to_regprocedure('public.has_org_permission(uuid,text)') is not null and to_regprocedure('public.crm_lead_visible(uuid)') is not null
            and to_regprocedure('public.crm_customer_visible(uuid)') is not null and to_regprocedure('public.crm_all_org_ids()') is not null
            and to_regprocedure('public.crm_pool_org_ids()') is not null and to_regprocedure('public.member_org_ids()') is not null
            and to_regprocedure('public.user_org_ids(text)') is not null and to_regprocedure('public.org_feature_set_core(uuid)') is not null
            and to_regprocedure('public.org_entitlement_core(uuid)') is not null and to_regprocedure('public.entitlement_edit_guard()') is not null
            and to_regprocedure('public.crm_transfer_ownership(uuid,uuid,uuid,boolean)') is not null
            and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings'
                   and column_name in ('enforce_subscription_policy', 'enforce_feature_matrix')) = 2)::text,
         case when (to_regprocedure('public.has_org_permission(uuid,text)') is not null and to_regprocedure('public.crm_lead_visible(uuid)') is not null
            and to_regprocedure('public.crm_customer_visible(uuid)') is not null and to_regprocedure('public.crm_all_org_ids()') is not null
            and to_regprocedure('public.crm_pool_org_ids()') is not null and to_regprocedure('public.member_org_ids()') is not null
            and to_regprocedure('public.user_org_ids(text)') is not null and to_regprocedure('public.org_feature_set_core(uuid)') is not null
            and to_regprocedure('public.org_entitlement_core(uuid)') is not null and to_regprocedure('public.entitlement_edit_guard()') is not null
            and to_regprocedure('public.crm_transfer_ownership(uuid,uuid,uuid,boolean)') is not null
            and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings'
                   and column_name in ('enforce_subscription_policy', 'enforce_feature_matrix')) = 2) then 'TAMAM' else 'DUR: bağımlılık eksik (P2-A / P2-0 / L runbook''ları)' end
) kontroller
order by sira;
