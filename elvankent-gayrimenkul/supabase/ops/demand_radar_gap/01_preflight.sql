-- =============================================================================
-- Talep Radar boşluk (supabase/pending/20270517000001_demand_radar_gap.sql, P5-3, DRG) — 1/5 ÖN KONTROL (KAPI)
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
  select 3, 'Ön koşul: Talep Radar çekirdeği (DR) canlıda — kapı, süzgeç, etkin küme, hücre, ikincil bastırma, crm_radar',
         (to_regprocedure('public._crm_radar_gate(uuid)') is not null and to_regprocedure('public._crm_radar_filters(jsonb)') is not null
            and to_regprocedure('public._crm_radar_active(uuid,public.listing_type,public.property_category,boolean)') is not null
            and to_regprocedure('public._crm_radar_count(bigint)') is not null and to_regprocedure('public._crm_radar_secondary(jsonb)') is not null
            and to_regprocedure('public.crm_radar(uuid,jsonb)') is not null)::text, case when (to_regprocedure('public._crm_radar_gate(uuid)') is not null and to_regprocedure('public._crm_radar_filters(jsonb)') is not null
            and to_regprocedure('public._crm_radar_active(uuid,public.listing_type,public.property_category,boolean)') is not null
            and to_regprocedure('public._crm_radar_count(bigint)') is not null and to_regprocedure('public._crm_radar_secondary(jsonb)') is not null
            and to_regprocedure('public.crm_radar(uuid,jsonb)') is not null) then 'TAMAM' else 'DUR: önce demand_radar (P5-1) runbook''u' end
  union all
  select 4, 'Ön koşul: KARAYS Match çekirdeği (MC) canlıda — _crm_match_gate, _crm_match_pairs (kind sütunu), match.core',
         (to_regprocedure('public._crm_match_gate(uuid)') is not null and to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)') is not null
            and coalesce(pg_get_function_result(to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)')) like '%kind text%', false)
            and exists (select 1 from public.feature_catalog where key = 'match.core'))::text, case when (to_regprocedure('public._crm_match_gate(uuid)') is not null and to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)') is not null
            and coalesce(pg_get_function_result(to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)')) like '%kind text%', false)
            and exists (select 1 from public.feature_catalog where key = 'match.core')) then 'TAMAM' else 'DUR: önce match_core (P3-1) ve match_events (P3-2) runbook''ları' end
  union all
  select 5, 'Çalışma anı bağımlılıkları — ilanlar, kriter konumları, yerel gün, yer adları', (to_regclass('public.properties') is not null and to_regclass('public.search_criteria_locations') is not null
            and to_regprocedure('public.crm_local_date(timestamp with time zone)') is not null
            and to_regclass('public.cities') is not null and to_regclass('public.districts') is not null and to_regclass('public.neighborhoods') is not null)::text,
         case when (to_regclass('public.properties') is not null and to_regclass('public.search_criteria_locations') is not null
            and to_regprocedure('public.crm_local_date(timestamp with time zone)') is not null
            and to_regclass('public.cities') is not null and to_regclass('public.districts') is not null and to_regclass('public.neighborhoods') is not null) then 'TAMAM' else 'DUR: bağımlılık eksik' end
  union all
  select 6, 'Ad çakışması — crm_radar_gap adlı farklı imzalı fonksiyon', exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'crm_radar_gap'
                   and p.oid <> coalesce(to_regprocedure('public.crm_radar_gap(uuid,jsonb)')::oid, 0))::text,
         case when exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'crm_radar_gap'
                   and p.oid <> coalesce(to_regprocedure('public.crm_radar_gap(uuid,jsonb)')::oid, 0)) then 'DUR: aynı adla farklı imzalı fonksiyon var' else 'TAMAM' end
  union all
  select 7, 'DRG uygulanmış mı — crm_radar_gap  [KAYDET]', (to_regprocedure('public.crm_radar_gap(uuid,jsonb)') is not null)::text,
         case when to_regprocedure('public.crm_radar_gap(uuid,jsonb)') is not null then 'BİLGİ: zaten var; 03 yeniden kurar' else 'TAMAM (henüz yok)' end
  union all
  select 8, 'Paket satırı / katalog satırı sayısı (DRG değiştirmez)', (select count(*) from public.plan_features)::text || ' / ' || (select count(*) from public.feature_catalog)::text, 'BİLGİ'
) kontroller
order by sira;
