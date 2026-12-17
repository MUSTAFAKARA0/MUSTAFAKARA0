-- =============================================================================
-- Talep Radar (supabase/pending/20270510000001_demand_radar.sql, P5-1, DR) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Fonksiyonlar: kapı, hücre, süzgeç, bant, kırılım, etkin küme, crm_radar, crm_radar_trend' as kontrol, (to_regprocedure('public._crm_radar_gate(uuid)') is not null and to_regprocedure('public._crm_radar_cell(bigint,bigint)') is not null and to_regprocedure('public._crm_radar_count(bigint)') is not null and to_regprocedure('public._crm_radar_filters(jsonb)') is not null and to_regprocedure('public._crm_radar_bands(numeric[],numeric[],uuid[])') is not null and to_regprocedure('public._crm_radar_items(text,integer[],uuid[])') is not null and to_regprocedure('public._crm_radar_stats(numeric[],uuid[])') is not null and to_regprocedure('public._crm_radar_secondary(jsonb)') is not null and to_regprocedure('public._crm_radar_partition(jsonb)') is not null and to_regprocedure('public._crm_radar_active(uuid,public.listing_type,public.property_category,boolean)') is not null and to_regprocedure('public.crm_radar(uuid,jsonb)') is not null and to_regprocedure('public.crm_radar_trend(uuid,date,date,timestamp with time zone,jsonb)') is not null)::text as deger,
         case when to_regprocedure('public._crm_radar_gate(uuid)') is not null and to_regprocedure('public._crm_radar_cell(bigint,bigint)') is not null and to_regprocedure('public._crm_radar_count(bigint)') is not null and to_regprocedure('public._crm_radar_filters(jsonb)') is not null and to_regprocedure('public._crm_radar_bands(numeric[],numeric[],uuid[])') is not null and to_regprocedure('public._crm_radar_items(text,integer[],uuid[])') is not null and to_regprocedure('public._crm_radar_stats(numeric[],uuid[])') is not null and to_regprocedure('public._crm_radar_secondary(jsonb)') is not null and to_regprocedure('public._crm_radar_partition(jsonb)') is not null and to_regprocedure('public._crm_radar_active(uuid,public.listing_type,public.property_category,boolean)') is not null and to_regprocedure('public.crm_radar(uuid,jsonb)') is not null and to_regprocedure('public.crm_radar_trend(uuid,date,date,timestamp with time zone,jsonb)') is not null then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Güvenlik: hepsi invoker (prosecdef = false), boş search_path; authenticated çalıştırır, anon / PUBLIC çalıştıramaz',
         (select string_agg(p.proname || ':' || case when p.prosecdef then 'definer' else 'invoker' end, ', ' order by p.proname) from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname in ('_crm_radar_gate', '_crm_radar_cell', '_crm_radar_count', '_crm_radar_filters', '_crm_radar_bands', '_crm_radar_items', '_crm_radar_stats', '_crm_radar_secondary', '_crm_radar_partition', '_crm_radar_active', 'crm_radar', 'crm_radar_trend')),
         case when ((select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_crm_radar_gate', '_crm_radar_cell', '_crm_radar_count', '_crm_radar_filters', '_crm_radar_bands', '_crm_radar_items', '_crm_radar_stats', '_crm_radar_secondary', '_crm_radar_partition', '_crm_radar_active', 'crm_radar', 'crm_radar_trend')) = 12
                and not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_crm_radar_gate', '_crm_radar_cell', '_crm_radar_count', '_crm_radar_filters', '_crm_radar_bands', '_crm_radar_items', '_crm_radar_stats', '_crm_radar_secondary', '_crm_radar_partition', '_crm_radar_active', 'crm_radar', 'crm_radar_trend')
                                  and (p.prosecdef or not coalesce(p.proconfig @> array['search_path=""'], false)
                                       or has_function_privilege('anon', p.oid, 'execute') or not has_function_privilege('authenticated', p.oid, 'execute')))) then 'TAMAM' else 'HATA' end
  union all
  select 3, 'Gövde özetleri (crm_radar · crm_radar_trend · _crm_radar_active)',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_radar(uuid,jsonb)')), 'yok') || ' · ' || coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_radar_trend(uuid,date,date,timestamp with time zone,jsonb)')), 'yok') || ' · ' || coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public._crm_radar_active(uuid,public.listing_type,public.property_category,boolean)')), 'yok'),
         case when ((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_radar(uuid,jsonb)')) is not distinct from 'e88404d2c422dd079e1fa766b456b020' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_radar_trend(uuid,date,date,timestamp with time zone,jsonb)')) is not distinct from '931054afab96366ca67e294208ba1d99' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public._crm_radar_active(uuid,public.listing_type,public.property_category,boolean)')) is not distinct from '5c499c29e7c81c3f125f9ca30ece2933') then 'TAMAM' else 'HATA' end
  union all
  select 4, 'Paket: analytics.demand yalnız Profesyonel ve Kurumsal; katalog satırı',
         coalesce((select string_agg(pf.plan_id, ', ' order by pf.plan_id) from public.plan_features pf where pf.feature_key = 'analytics.demand'), 'yok'),
         case when ((select count(*) from public.plan_features where feature_key = 'analytics.demand' and plan_id in ('profesyonel', 'kurumsal')) = 2
                and not exists (select 1 from public.plan_features where feature_key = 'analytics.demand' and plan_id not in ('profesyonel', 'kurumsal'))
                and exists (select 1 from public.feature_catalog where key = 'analytics.demand' and kind = 'plan')) then 'TAMAM' else 'HATA' end
  union all
  select 5, 'Eğilim indeksi search_criteria_events (organization_id, action, created_at)', coalesce(pg_get_indexdef(to_regclass('public.search_criteria_events_org_action_idx')), 'yok'),
         case when coalesce(pg_get_indexdef(to_regclass('public.search_criteria_events_org_action_idx')) like '%ON public.search_criteria_events USING btree (organization_id, action, created_at)', false) then 'TAMAM' else 'HATA' end
  union all
  select 6, 'Paket satırı sayısı (02 satır 2 + 2 olmalı)', (select count(*) from public.plan_features)::text, 'BİLGİ'
  union all
  select 7, 'Katalog satırı sayısı (02 satır 3 + 1 olmalı; zaten varsa aynı)', (select count(*) from public.feature_catalog)::text, 'BİLGİ'
  union all
  select 8, 'Ofise özel analytics.demand hakkı (02 satır 4 ile aynı)', (select count(*) from public.org_feature_grants where feature_key = 'analytics.demand')::text, 'BİLGİ'
  union all
  select 9, 'Müşteri / kriter / kriter geçmişi sayısı (02 satır 5 ile aynı olmalı)', (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.search_criteria)::text || ' / ' || (select count(*) from public.search_criteria_events)::text, 'BİLGİ'
  union all
  select 10, 'karay_schema_version() (değişmemeli)', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ'
) kontroller
order by sira;
