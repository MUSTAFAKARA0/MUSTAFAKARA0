-- =============================================================================
-- Yapılandırılmış müşteri talep (arama) kriterleri (supabase/pending/20261222000001_search_criteria.sql, P2-D, SC) — 1/5 ÖN KONTROL (KAPI)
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
              else 'demo işareti yok' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu? Vercel''deki NEXT_PUBLIC_SUPABASE_URL ile panelden karşılaştırın' as durum
  union all
  select 2, 'Sunucu / rol', current_database() || ' · PostgreSQL ' || current_setting('server_version') || ' · rol ' || current_user, 'BİLGİ'
  union all
  select 3, 'Şema sürümü — karay_schema_version()  [KAYDET]', coalesce((select surum from v), 'fonksiyon yok'),
         case when (select surum from v) is null then 'DUR: fonksiyon yok — önceki migration''lar eksik (PRODUCTION_MIGRATION.md)'
              when (select surum from v) < '20261018000001' then 'DUR: şema eski — önce 20261018000001''e kadar migration''lar'
              when (select surum from v) = '20261018000001' then 'TAMAM (beklenen sürüm; bu betik sürümü DEĞİŞTİRMEZ)'
              else 'BİLGİ: şema daha yeni; bu betik sürümü değiştirmez' end
  union all
  select 4, 'Ön koşul: P2-B (sales_pipeline) ve P2-A canlıda — pipeline_stages, crm_customer_visible',
         (to_regclass('public.pipeline_stages') is not null and to_regprocedure('public.crm_customer_visible(uuid)') is not null)::text,
         case when to_regclass('public.pipeline_stages') is not null and to_regprocedure('public.crm_customer_visible(uuid)') is not null
              then 'TAMAM' else 'DUR: önce sales_pipeline (P2-B) ve customer_management (P2-A) runbook''ları' end
  union all
  select 5, 'Ön koşul: P2-0 ve L — feature_write_guard, entitlement_write_guard, entitlement_edit_guard, submit_lead',
         (to_regprocedure('public.feature_write_guard()') is not null and to_regprocedure('public.entitlement_write_guard()') is not null
            and to_regprocedure('public.entitlement_edit_guard()') is not null
            and to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamptz,boolean,text,text)') is not null)::text,
         case when to_regprocedure('public.feature_write_guard()') is not null and to_regprocedure('public.entitlement_write_guard()') is not null
                and to_regprocedure('public.entitlement_edit_guard()') is not null
                and to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamptz,boolean,text,text)') is not null
              then 'TAMAM' else 'DUR: önce feature_matrix ve subscription_entitlements runbook''ları' end
  union all
  select 6, 'Paket matrisinde crm.requests (üç pakette)',
         (select count(*) from public.plan_features where feature_key = 'crm.requests')::text,
         case when (select count(*) from public.plan_features where feature_key = 'crm.requests') = 3 then 'TAMAM' else 'DUR: paket matrisi beklenen değil (P2-0 04)' end
  union all
  select 7, 'SC uygulanmış mı — search_criteria  [KAYDET]', (to_regclass('public.search_criteria') is not null)::text,
         case when to_regclass('public.search_criteria') is not null then 'BİLGİ: zaten var; 03 yeniden kurar (mevcut kriterler korunur)' else 'TAMAM (henüz yok)' end
  union all
  select 8, 'Taksonomi: il / ilçe / mahalle / gayrimenkul türü / özellik',
         (select count(*) from public.cities)::text || ' / ' || (select count(*) from public.districts)::text || ' / ' || (select count(*) from public.neighborhoods)::text
           || ' / ' || (select count(*) from public.property_types)::text || ' / ' || (select count(*) from public.features)::text,
         case when (select count(*) from public.cities) > 0 and (select count(*) from public.property_types) > 0 then 'TAMAM' else 'DUR: taksonomi boş' end
  union all
  select 9, 'Müşteri sayısı (sütun eklenir: marketing_consent_at; veri değişmez)', (select count(*) from public.customers)::text, 'BİLGİ'
  union all
  select 10, 'Çalışma anı bağımlılıkları — has_org_permission, crm_lead_visible, org_entitlement_core, org_has_feature_core, platform_settings bayrakları',
         (to_regprocedure('public.has_org_permission(uuid,text)') is not null and to_regprocedure('public.crm_lead_visible(uuid)') is not null
            and to_regprocedure('public.org_entitlement_core(uuid)') is not null and to_regprocedure('public.org_has_feature_core(uuid,text)') is not null
            and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings'
                   and column_name in ('enforce_subscription_policy', 'enforce_feature_matrix')) = 2)::text,
         case when (to_regprocedure('public.has_org_permission(uuid,text)') is not null and to_regprocedure('public.crm_lead_visible(uuid)') is not null
            and to_regprocedure('public.org_entitlement_core(uuid)') is not null and to_regprocedure('public.org_has_feature_core(uuid,text)') is not null
            and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings'
                   and column_name in ('enforce_subscription_policy', 'enforce_feature_matrix')) = 2) then 'TAMAM' else 'DUR: bağımlılık eksik (P2-A / P2-0 / L runbook''ları)' end
) kontroller
order by sira;
