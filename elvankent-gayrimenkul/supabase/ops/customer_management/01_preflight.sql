-- =============================================================================
-- Müşteri yönetimi ve danışman görünürlüğü (supabase/pending/20261209000001_customer_management.sql, P2-A, CM) — 1/5 ÖN KONTROL (KAPI)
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
  select 4, 'Ön koşul: P2-0 (feature_matrix) canlıda — plan_features, entitlement_edit_guard, feature_write_guard',
         (to_regclass('public.plan_features') is not null and to_regprocedure('public.entitlement_edit_guard()') is not null and to_regprocedure('public.feature_write_guard()') is not null)::text,
         case when to_regclass('public.plan_features') is not null and to_regprocedure('public.entitlement_edit_guard()') is not null and to_regprocedure('public.feature_write_guard()') is not null
              then 'TAMAM' else 'DUR: önce feature_matrix runbook''u (P2-0)' end
  union all
  select 5, 'Ön koşul: L (subscription_entitlements) ve kiracı sertleştirmesi (crm_assignee_guard) canlıda',
         (to_regprocedure('public.org_entitlement_core(uuid)') is not null and to_regprocedure('public.crm_assignee_guard()') is not null)::text,
         case when to_regprocedure('public.org_entitlement_core(uuid)') is not null and to_regprocedure('public.crm_assignee_guard()') is not null
              then 'TAMAM' else 'DUR: önce subscription_entitlements ve tenant_hardening runbook''ları' end
  union all
  select 6, 'Gerekli: customers, leads, appointments, lead_activities, collections, collection_items, audit_logs, write_audit, user_org_ids',
         (to_regclass('public.customers') is not null and to_regclass('public.leads') is not null and to_regclass('public.appointments') is not null
            and to_regclass('public.lead_activities') is not null and to_regclass('public.collections') is not null and to_regclass('public.collection_items') is not null
            and to_regclass('public.audit_logs') is not null and to_regprocedure('public.write_audit(uuid,text,text,text,text,jsonb)') is not null
            and to_regprocedure('public.user_org_ids(text)') is not null)::text,
         case when to_regclass('public.customers') is not null and to_regclass('public.leads') is not null and to_regclass('public.appointments') is not null
                and to_regclass('public.lead_activities') is not null and to_regclass('public.collections') is not null and to_regclass('public.collection_items') is not null
                and to_regclass('public.audit_logs') is not null and to_regprocedure('public.write_audit(uuid,text,text,text,text,jsonb)') is not null
                and to_regprocedure('public.user_org_ids(text)') is not null
              then 'TAMAM' else 'DUR: gerekli nesne yok' end
  union all
  select 7, 'CM uygulanmış mı — crm_settings  [KAYDET]', (to_regclass('public.crm_settings') is not null)::text,
         case when to_regclass('public.crm_settings') is not null then 'BİLGİ: zaten var; 03 yeniden kurar (zararsız, mevcut ayarlar korunur)' else 'TAMAM (henüz yok)' end
  union all
  select 8, 'Ofis sayısı (hepsi "herkes görür" = all ile başlar; davranış değişmez)', (select count(*) from public.organizations)::text, 'BİLGİ'
  union all
  select 9, 'İletişim bilgisi olmayan müşteri (telefon ve e-posta boş; kısıt yeniden kurulurken doğrulanır)',
         (select count(*) from public.customers c where c.phone is null and c.email is null)::text,
         case when (select count(*) from public.customers c where c.phone is null and c.email is null) = 0 then 'TAMAM'
              else 'DUR: kısıt doğrulaması başarısız olur — kayıtları inceleyin' end
  union all
  select 10, 'restricted_edit_lock (P2-0 düzenleme kilidi)', coalesce((select x.n from xmltable('/table/row' passing query_to_xml('select restricted_edit_lock::text as n from public.platform_settings where id', false, false, '') columns n text path 'n') x limit 1), 'sütun yok'),
         'BİLGİ: açıksa kısıtlı ofiste profil / etiket / iletişim düzenlemesi kapalı; devir, arşiv ve kişisel veri işlemleri açık'
) kontroller
order by sira;
