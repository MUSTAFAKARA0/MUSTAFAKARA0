-- =============================================================================
-- Talep Radar listesi (supabase/pending/20270626000001_demand_radar_list.sql, DRL) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Şema sürümü — karay_schema_version()  [KAYDET]' as kontrol, coalesce(case when to_regprocedure('public.karay_schema_version()') is null then null else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'fonksiyon yok') as deger,
         case when coalesce(case when to_regprocedure('public.karay_schema_version()') is null then null else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, '') < '20261018000001' then 'DUR: şema sürümü eski ya da yok' else 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' end as durum
  union all
  select 2, 'Ön koşul: Talep Radar çekirdeği (DR)', (to_regprocedure('public._crm_radar_gate(uuid)') is not null and to_regprocedure('public._crm_radar_filters(jsonb)') is not null
            and to_regprocedure('public._crm_radar_active(uuid,public.listing_type,public.property_category,boolean)') is not null
            and to_regprocedure('public.crm_radar(uuid,jsonb)') is not null
            and to_regprocedure('public.crm_radar_trend(uuid,date,date,timestamp with time zone,jsonb)') is not null)::text,
         case when (to_regprocedure('public._crm_radar_gate(uuid)') is not null and to_regprocedure('public._crm_radar_filters(jsonb)') is not null
            and to_regprocedure('public._crm_radar_active(uuid,public.listing_type,public.property_category,boolean)') is not null
            and to_regprocedure('public.crm_radar(uuid,jsonb)') is not null
            and to_regprocedure('public.crm_radar_trend(uuid,date,date,timestamp with time zone,jsonb)') is not null) then 'TAMAM' else 'DUR: önce demand_radar runbook''u' end
  union all
  select 3, 'Ön koşul: KARAYS Match çekirdeği (MC)', (to_regprocedure('public._crm_match_gate(uuid)') is not null and to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)') is not null
            and coalesce(pg_get_function_result(to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)')) like '%kind text%', false))::text,
         case when (to_regprocedure('public._crm_match_gate(uuid)') is not null and to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)') is not null
            and coalesce(pg_get_function_result(to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)')) like '%kind text%', false)) then 'TAMAM' else 'DUR: önce match_core ve match_events runbook''ları' end
  union all
  select 4, 'Çalışma anı bağımlılıkları — kriter konumları ve olayları, yerel gün, görünürlük, dönem denetimi', (to_regclass('public.search_criteria_locations') is not null and to_regclass('public.search_criteria_events') is not null
            and to_regprocedure('public.crm_local_date(timestamp with time zone)') is not null and to_regprocedure('public.crm_all_org_ids()') is not null
            and to_regprocedure('public._crm_an_window(uuid,date,date,timestamp with time zone,text)') is not null)::text,
         case when (to_regclass('public.search_criteria_locations') is not null and to_regclass('public.search_criteria_events') is not null
            and to_regprocedure('public.crm_local_date(timestamp with time zone)') is not null and to_regprocedure('public.crm_all_org_ids()') is not null
            and to_regprocedure('public._crm_an_window(uuid,date,date,timestamp with time zone,text)') is not null) then 'TAMAM' else 'DUR: bağımlılık eksik' end
  union all
  select 5, 'Ad çakışması — crm_radar_customers adlı farklı imzalı fonksiyon', exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'crm_radar_customers'
                   and p.oid <> coalesce(to_regprocedure('public.crm_radar_customers(uuid,jsonb,text,date,date,integer,integer)')::oid, 0))::text,
         case when exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'crm_radar_customers'
                   and p.oid <> coalesce(to_regprocedure('public.crm_radar_customers(uuid,jsonb,text,date,date,integer,integer)')::oid, 0)) then 'DUR: aynı adla farklı imzalı fonksiyon var' else 'TAMAM' end
  union all
  select 6, 'DRL uygulanmış mı  [KAYDET]', (to_regprocedure('public.crm_radar_customers(uuid,jsonb,text,date,date,integer,integer)') is not null)::text,
         case when to_regprocedure('public.crm_radar_customers(uuid,jsonb,text,date,date,integer,integer)') is not null then 'BİLGİ: zaten var; 03 yeniden kurar' else 'TAMAM (henüz yok)' end
  union all
  select 7, 'Paket satırı / katalog satırı sayısı (DRL değiştirmez)', (select count(*) from public.plan_features)::text || ' / ' || (select count(*) from public.feature_catalog)::text, 'BİLGİ'
) kontroller
order by sira;
