-- =============================================================================
-- Talep Radar boşluk (supabase/pending/20270517000001_demand_radar_gap.sql, P5-3, DRG) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Fonksiyon: crm_radar_gap(uuid, jsonb)' as kontrol, (to_regprocedure('public.crm_radar_gap(uuid,jsonb)') is not null)::text as deger,
         case when to_regprocedure('public.crm_radar_gap(uuid,jsonb)') is not null then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Güvenlik: invoker (prosecdef = false), stable, boş search_path; authenticated çalıştırır, anon / PUBLIC çalıştıramaz',
         coalesce((select case when p.prosecdef then 'definer' else 'invoker' end || ' · ' || p.provolatile::text || ' · ' || coalesce(array_to_string(p.proconfig, ','), '')
                     from pg_proc p where p.oid = to_regprocedure('public.crm_radar_gap(uuid,jsonb)')), 'yok'),
         case when ((select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'crm_radar_gap') = 1
                and not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'crm_radar_gap'
                                  and (p.prosecdef or p.provolatile <> 's' or not coalesce(p.proconfig @> array['search_path=""'], false)
                                       or has_function_privilege('anon', p.oid, 'execute') or not has_function_privilege('authenticated', p.oid, 'execute')))) then 'TAMAM' else 'HATA' end
  union all
  select 3, 'Gövde özeti (crm_radar_gap)', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_radar_gap(uuid,jsonb)')), 'yok'), case when ((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_radar_gap(uuid,jsonb)')) is not distinct from 'e9e26bb9bee6c4401a18b944c42588af') then 'TAMAM' else 'HATA' end
  union all
  select 4, 'Ön koşullar hâlâ yerinde (DR ve KARAYS Match)', ((to_regprocedure('public._crm_radar_gate(uuid)') is not null and to_regprocedure('public._crm_radar_filters(jsonb)') is not null
            and to_regprocedure('public._crm_radar_active(uuid,public.listing_type,public.property_category,boolean)') is not null
            and to_regprocedure('public._crm_radar_count(bigint)') is not null and to_regprocedure('public._crm_radar_secondary(jsonb)') is not null
            and to_regprocedure('public.crm_radar(uuid,jsonb)') is not null) and (to_regprocedure('public._crm_match_gate(uuid)') is not null and to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)') is not null
            and coalesce(pg_get_function_result(to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)')) like '%kind text%', false)
            and exists (select 1 from public.feature_catalog where key = 'match.core')))::text, case when (to_regprocedure('public._crm_radar_gate(uuid)') is not null and to_regprocedure('public._crm_radar_filters(jsonb)') is not null
            and to_regprocedure('public._crm_radar_active(uuid,public.listing_type,public.property_category,boolean)') is not null
            and to_regprocedure('public._crm_radar_count(bigint)') is not null and to_regprocedure('public._crm_radar_secondary(jsonb)') is not null
            and to_regprocedure('public.crm_radar(uuid,jsonb)') is not null) and (to_regprocedure('public._crm_match_gate(uuid)') is not null and to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)') is not null
            and coalesce(pg_get_function_result(to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)')) like '%kind text%', false)
            and exists (select 1 from public.feature_catalog where key = 'match.core')) then 'TAMAM' else 'HATA' end
  union all
  select 5, 'Paket satırı / katalog satırı sayısı (02 satır 2 ile aynı olmalı)', (select count(*) from public.plan_features)::text || ' / ' || (select count(*) from public.feature_catalog)::text, 'BİLGİ'
  union all
  select 6, 'Müşteri / kriter / ilan sayısı (02 satır 3 ile aynı olmalı)', (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.search_criteria)::text || ' / ' || (select count(*) from public.properties)::text, 'BİLGİ'
  union all
  select 7, 'karay_schema_version() (değişmemeli)', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ'
) kontroller
order by sira;
