-- =============================================================================
-- Talep Radar (supabase/pending/20270510000001_demand_radar.sql, P5-1, DR) — 1/5 ÖN KONTROL (KAPI)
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
  select 3, 'Ön koşul: arama kriterleri (SC) canlıda — search_criteria, konumlar, geçmiş',
         (to_regclass('public.search_criteria') is not null and to_regclass('public.search_criteria_locations') is not null and to_regclass('public.search_criteria_events') is not null)::text,
         case when to_regclass('public.search_criteria') is not null and to_regclass('public.search_criteria_locations') is not null and to_regclass('public.search_criteria_events') is not null
              then 'TAMAM' else 'DUR: önce search_criteria (P2-D) runbook''u' end
  union all
  select 4, 'Ön koşul: CRM analitik (AN) canlıda — _crm_an_window',
         (to_regprocedure('public._crm_an_window(uuid,date,date,timestamp with time zone,text)') is not null)::text,
         case when to_regprocedure('public._crm_an_window(uuid,date,date,timestamp with time zone,text)') is not null
              then 'TAMAM' else 'DUR: önce crm_analytics (P2-E) runbook''u' end
  union all
  select 5, 'Çalışma anı bağımlılıkları — yerel gün, paket kümesi, abonelik, izin, katalog, müşteri birleştirme sütunu',
         (to_regclass('public.search_criteria') is not null and to_regclass('public.search_criteria_locations') is not null
            and to_regclass('public.search_criteria_events') is not null
            and to_regprocedure('public._crm_an_window(uuid,date,date,timestamp with time zone,text)') is not null
            and to_regprocedure('public.crm_local_date(timestamp with time zone)') is not null and to_regprocedure('public.org_feature_set(uuid)') is not null
            and to_regprocedure('public.org_entitlement(uuid)') is not null and to_regprocedure('public.has_org_permission(uuid,text)') is not null
            and to_regclass('public.feature_catalog') is not null and to_regclass('public.plan_features') is not null and to_regclass('public.org_feature_grants') is not null
            and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'customers' and column_name = 'merged_into'))::text, case when (to_regclass('public.search_criteria') is not null and to_regclass('public.search_criteria_locations') is not null
            and to_regclass('public.search_criteria_events') is not null
            and to_regprocedure('public._crm_an_window(uuid,date,date,timestamp with time zone,text)') is not null
            and to_regprocedure('public.crm_local_date(timestamp with time zone)') is not null and to_regprocedure('public.org_feature_set(uuid)') is not null
            and to_regprocedure('public.org_entitlement(uuid)') is not null and to_regprocedure('public.has_org_permission(uuid,text)') is not null
            and to_regclass('public.feature_catalog') is not null and to_regclass('public.plan_features') is not null and to_regclass('public.org_feature_grants') is not null
            and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'customers' and column_name = 'merged_into')) then 'TAMAM' else 'DUR: bağımlılık eksik' end
  union all
  select 6, 'Paket anahtarı çakışması — analytics.demand başka amaçla katalogda mı',
         coalesce((select label || ' · ' || kind from public.feature_catalog where key = 'analytics.demand'), 'yok'),
         case when (exists (select 1 from public.feature_catalog where key = 'analytics.demand')
             and (to_regprocedure('public.crm_radar(uuid,jsonb)') is null
                  or not exists (select 1 from public.feature_catalog where key = 'analytics.demand' and label = 'Talep Radar: bölgesel talep analizi' and kind = 'plan'))) then 'DUR: analytics.demand başka amaçla kullanılıyor' else 'TAMAM' end
  union all
  select 7, 'Ad çakışması — Radar adlı farklı imzalı fonksiyon', exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_crm_radar_gate', '_crm_radar_cell', '_crm_radar_count', '_crm_radar_filters', '_crm_radar_bands', '_crm_radar_items', '_crm_radar_stats', '_crm_radar_secondary', '_crm_radar_partition', '_crm_radar_active', 'crm_radar', 'crm_radar_trend')
                   and p.oid not in (coalesce(to_regprocedure('public._crm_radar_gate(uuid)')::oid, 0), coalesce(to_regprocedure('public._crm_radar_cell(bigint,bigint)')::oid, 0), coalesce(to_regprocedure('public._crm_radar_count(bigint)')::oid, 0), coalesce(to_regprocedure('public._crm_radar_filters(jsonb)')::oid, 0), coalesce(to_regprocedure('public._crm_radar_bands(numeric[],numeric[],uuid[])')::oid, 0), coalesce(to_regprocedure('public._crm_radar_items(text,integer[],uuid[])')::oid, 0), coalesce(to_regprocedure('public._crm_radar_stats(numeric[],uuid[])')::oid, 0), coalesce(to_regprocedure('public._crm_radar_secondary(jsonb)')::oid, 0), coalesce(to_regprocedure('public._crm_radar_partition(jsonb)')::oid, 0), coalesce(to_regprocedure('public._crm_radar_active(uuid,public.listing_type,public.property_category,boolean)')::oid, 0), coalesce(to_regprocedure('public.crm_radar(uuid,jsonb)')::oid, 0), coalesce(to_regprocedure('public.crm_radar_trend(uuid,date,date,timestamp with time zone,jsonb)')::oid, 0)))::text,
         case when exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_crm_radar_gate', '_crm_radar_cell', '_crm_radar_count', '_crm_radar_filters', '_crm_radar_bands', '_crm_radar_items', '_crm_radar_stats', '_crm_radar_secondary', '_crm_radar_partition', '_crm_radar_active', 'crm_radar', 'crm_radar_trend')
                   and p.oid not in (coalesce(to_regprocedure('public._crm_radar_gate(uuid)')::oid, 0), coalesce(to_regprocedure('public._crm_radar_cell(bigint,bigint)')::oid, 0), coalesce(to_regprocedure('public._crm_radar_count(bigint)')::oid, 0), coalesce(to_regprocedure('public._crm_radar_filters(jsonb)')::oid, 0), coalesce(to_regprocedure('public._crm_radar_bands(numeric[],numeric[],uuid[])')::oid, 0), coalesce(to_regprocedure('public._crm_radar_items(text,integer[],uuid[])')::oid, 0), coalesce(to_regprocedure('public._crm_radar_stats(numeric[],uuid[])')::oid, 0), coalesce(to_regprocedure('public._crm_radar_secondary(jsonb)')::oid, 0), coalesce(to_regprocedure('public._crm_radar_partition(jsonb)')::oid, 0), coalesce(to_regprocedure('public._crm_radar_active(uuid,public.listing_type,public.property_category,boolean)')::oid, 0), coalesce(to_regprocedure('public.crm_radar(uuid,jsonb)')::oid, 0), coalesce(to_regprocedure('public.crm_radar_trend(uuid,date,date,timestamp with time zone,jsonb)')::oid, 0))) then 'DUR: aynı adla farklı imzalı fonksiyon var' else 'TAMAM' end
  union all
  select 8, 'Ad çakışması — search_criteria_events_org_action_idx farklı tanımla', (to_regclass('public.search_criteria_events_org_action_idx') is not null and not coalesce(pg_get_indexdef(to_regclass('public.search_criteria_events_org_action_idx')) like '%ON public.search_criteria_events USING btree (organization_id, action, created_at)', false))::text,
         case when (to_regclass('public.search_criteria_events_org_action_idx') is not null and not coalesce(pg_get_indexdef(to_regclass('public.search_criteria_events_org_action_idx')) like '%ON public.search_criteria_events USING btree (organization_id, action, created_at)', false)) then 'DUR: aynı adla farklı tanımlı indeks var' else 'TAMAM' end
  union all
  select 9, 'DR uygulanmış mı — crm_radar  [KAYDET]', (to_regprocedure('public.crm_radar(uuid,jsonb)') is not null)::text,
         case when to_regprocedure('public.crm_radar(uuid,jsonb)') is not null then 'BİLGİ: zaten var; 03 yeniden kurar' else 'TAMAM (henüz yok)' end
  union all
  select 10, 'Paket satırı / katalog satırı sayısı', (select count(*) from public.plan_features)::text || ' / ' || (select count(*) from public.feature_catalog)::text, 'BİLGİ'
) kontroller
order by sira;
