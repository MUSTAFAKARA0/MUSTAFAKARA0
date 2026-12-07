-- =============================================================================
-- Satış aşamaları, Kanban ve zaman çizelgesi (supabase/pending/20261215000001_sales_pipeline.sql, P2-B, SP) — 1/5 ÖN KONTROL (KAPI)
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
  select 4, 'Ön koşul: P2-A (customer_management) canlıda — crm_settings, crm_all_org_ids()',
         (to_regclass('public.crm_settings') is not null and to_regprocedure('public.crm_all_org_ids()') is not null)::text,
         case when to_regclass('public.crm_settings') is not null and to_regprocedure('public.crm_all_org_ids()') is not null
              then 'TAMAM' else 'DUR: önce customer_management runbook''u (P2-A)' end
  union all
  select 5, 'Ön koşul: P2-0 ve L — org_has_feature_core, org_entitlement_core, entitlement_edit_guard',
         (to_regprocedure('public.org_has_feature_core(uuid,text)') is not null and to_regprocedure('public.org_entitlement_core(uuid)') is not null
            and to_regprocedure('public.entitlement_edit_guard()') is not null)::text,
         case when to_regprocedure('public.org_has_feature_core(uuid,text)') is not null and to_regprocedure('public.org_entitlement_core(uuid)') is not null
                and to_regprocedure('public.entitlement_edit_guard()') is not null
              then 'TAMAM' else 'DUR: önce feature_matrix ve subscription_entitlements runbook''ları' end
  union all
  select 6, 'Paket matrisinde aşama anahtarları (crm.stages_standard tüm paketlerde; crm.stages_custom, crm.kanban yalnız Pro/Kurumsal)',
         (select count(*) from public.plan_features where feature_key in ('crm.stages_standard', 'crm.stages_custom', 'crm.kanban', 'crm.timeline'))::text,
         case when (select count(*) from public.plan_features where feature_key = 'crm.stages_standard') = 3
                and not exists (select 1 from public.plan_features where plan_id = 'baslangic' and feature_key in ('crm.stages_custom', 'crm.kanban', 'crm.timeline'))
              then 'TAMAM' else 'DUR: paket matrisi beklenen değil (P2-0 04)' end
  union all
  select 7, 'SP uygulanmış mı — pipeline_stages  [KAYDET]', (to_regclass('public.pipeline_stages') is not null)::text,
         case when to_regclass('public.pipeline_stages') is not null then 'BİLGİ: zaten var; 03 yeniden kurar (zararsız, mevcut aşamalar korunur)' else 'TAMAM (henüz yok)' end
  union all
  select 8, 'Ofis sayısı (her ofise 8 standart aşama eklenir)', (select count(*) from public.organizations)::text, 'BİLGİ'
  union all
  select 9, 'Aşamaya yerleşecek açık talep (yeni / iletişim / görüşme / randevu / takipte)', (select count(*) from public.leads l where l.deleted_at is null and l.status in ('new', 'contacted', 'meeting', 'appointment', 'follow_up'))::text,
         'BİLGİ: kapanmış ve iptal talepler aşamasız kalır (sonuç uydurulmaz)'
  union all
  select 10, 'Toplam talep (03 tek işlemde günceller; leads kısa süre kilitli)', (select count(*) from public.leads)::text,
         case when (select count(*) from public.leads) > 20000 then 'DUR: büyük tablo — toplu (parçalı) geçiş planı gerekir'
              else 'TAMAM (küçük tablo; kilit birkaç saniyenin altında)' end
) kontroller
order by sira;
