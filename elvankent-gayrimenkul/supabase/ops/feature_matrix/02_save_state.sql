-- =============================================================================
-- Merkezi özellik ve paket yetki matrisi (supabase/pending/20261208000001_feature_matrix.sql, P2-0, FM) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET feature_catalog var mı' as ad, (to_regclass('public.feature_catalog') is not null)::text as deger
  union all
  select 2, 'KAYDET plans eski sütunları (id: crm/analytics/pdf/custom_domain)',
         (select string_agg(p.id || ': ' || p.crm_enabled::text || '/' || p.analytics_enabled::text || '/' || p.pdf_enabled::text || '/' || p.custom_domain_enabled::text, ' · ' order by p.sort_order, p.id) from public.plans p)
  union all
  select 3, 'KAYDET enforce_subscription_policy', coalesce((select x.n from xmltable('/table/row' passing query_to_xml('select enforce_subscription_policy::text as n from public.platform_settings where id', false, false, '') columns n text path 'n') x limit 1), 'sütun yok')
  union all
  select 4, 'KAYDET şema sürümü',
         case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok'
              else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
