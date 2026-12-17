-- =============================================================================
-- Yetki temizliği: istemci rollerinde gereksiz tablo ve sıra yetkileri — 5/5 GERİ DÖNÜŞ (20270329000001_privilege_cleanup.sql'i geri alır)
--
-- Yetkiler 16.12.2026 envanterindeki ÖNCEKİ duruma birebir döner (G-5 YENİDEN oluşur); denetim fonksiyonu kaldırılır.
-- Hiçbir veri değişmez. Liste, uygulamadan önceki katalogdan üretilmiştir (yerel = canlı; özet karşılaştırıldı).
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

grant truncate on table public.platform_leads to anon;
grant references on table public.cities, public.districts, public.features, public.media_assets, public.neighborhoods, public.pages, public.platform_leads, public.platform_settings, public.posts, public.properties, public.property_features, public.property_types, public.redirects, public.region_pages to anon;
grant trigger on table public.cities, public.districts, public.features, public.media_assets, public.neighborhoods, public.pages, public.platform_leads, public.platform_settings, public.posts, public.properties, public.property_features, public.property_types, public.redirects, public.region_pages to anon;
grant truncate on table public.appointments, public.collection_items, public.collections, public.customers, public.design_family_settings, public.leads, public.notification_deliveries, public.organization_design_families, public.organization_members, public.pages, public.platform_leads, public.posts, public.profiles, public.properties, public.property_features, public.property_locations, public.redirects, public.region_pages to authenticated;
grant references on table public.appointments, public.audit_logs, public.cities, public.collection_items, public.collections, public.customers, public.design_family_settings, public.districts, public.favorites, public.features, public.lead_activities, public.leads, public.neighborhoods, public.notification_deliveries, public.organization_counters, public.organization_design_families, public.organization_members, public.organization_notification_settings, public.organization_settings, public.organization_setup, public.organizations, public.pages, public.plans, public.platform_leads, public.platform_settings, public.posts, public.profiles, public.properties, public.property_events, public.property_features, public.property_locations, public.property_price_history, public.property_stats, public.property_types, public.redirects, public.region_pages, public.role_permissions, public.site_config_revisions, public.site_configs, public.subscriptions to authenticated;
grant trigger on table public.appointments, public.audit_logs, public.cities, public.collection_items, public.collections, public.customers, public.design_family_settings, public.districts, public.favorites, public.features, public.lead_activities, public.leads, public.neighborhoods, public.notification_deliveries, public.organization_counters, public.organization_design_families, public.organization_members, public.organization_notification_settings, public.organization_settings, public.organization_setup, public.organizations, public.pages, public.plans, public.platform_leads, public.platform_settings, public.posts, public.profiles, public.properties, public.property_events, public.property_features, public.property_locations, public.property_price_history, public.property_stats, public.property_types, public.redirects, public.region_pages, public.role_permissions, public.site_config_revisions, public.site_configs, public.subscriptions to authenticated;
grant select on table public.platform_leads to anon;
grant select on table public.platform_settings to anon;
grant insert on table public.platform_leads to anon;
grant update on table public.platform_leads to anon;
grant update on table public.platform_settings to anon;
grant delete on table public.platform_leads to anon;
grant insert, delete on table public.platform_leads to authenticated;
grant usage on sequence public.audit_logs_id_seq, public.cities_id_seq, public.collection_events_id_seq, public.digest_runs_id_seq, public.districts_id_seq, public.features_id_seq, public.lead_activities_id_seq, public.lead_stage_events_id_seq, public.match_event_history_id_seq, public.match_refresh_failures_id_seq, public.neighborhoods_id_seq, public.notifications_id_seq, public.privacy_erasure_ledger_id_seq, public.property_events_id_seq, public.property_price_history_id_seq, public.property_types_id_seq, public.redirects_id_seq, public.search_criteria_events_id_seq, public.search_criteria_locations_id_seq, public.task_events_id_seq to anon;
grant select on sequence public.audit_logs_id_seq, public.cities_id_seq, public.collection_events_id_seq, public.digest_runs_id_seq, public.districts_id_seq, public.features_id_seq, public.lead_activities_id_seq, public.lead_stage_events_id_seq, public.match_event_history_id_seq, public.match_refresh_failures_id_seq, public.neighborhoods_id_seq, public.notifications_id_seq, public.privacy_erasure_ledger_id_seq, public.property_events_id_seq, public.property_price_history_id_seq, public.property_types_id_seq, public.redirects_id_seq, public.search_criteria_events_id_seq, public.search_criteria_locations_id_seq, public.task_events_id_seq to anon;
grant update on sequence public.audit_logs_id_seq, public.cities_id_seq, public.collection_events_id_seq, public.digest_runs_id_seq, public.districts_id_seq, public.features_id_seq, public.lead_activities_id_seq, public.lead_stage_events_id_seq, public.match_event_history_id_seq, public.match_refresh_failures_id_seq, public.neighborhoods_id_seq, public.notifications_id_seq, public.privacy_erasure_ledger_id_seq, public.property_events_id_seq, public.property_price_history_id_seq, public.property_types_id_seq, public.redirects_id_seq, public.search_criteria_events_id_seq, public.search_criteria_locations_id_seq, public.task_events_id_seq to anon;

drop function if exists public.privilege_audit();

do $kontrol$
begin
  if not ((select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join (values ('anon'), ('authenticated')) r(rol) cross join (values ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) pr(priv) where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p') and has_table_privilege(r.rol, c.oid, pr.priv))::text || ' / ' || (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join (values ('anon'), ('authenticated')) r(rol) cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) pr(priv) where n.nspname = 'public' and c.relname in ('platform_leads', 'platform_settings') and has_table_privilege(r.rol, c.oid, pr.priv))::text || ' / ' || (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join (values ('USAGE'), ('SELECT'), ('UPDATE')) pr(priv) where n.nspname = 'public' and c.relkind = 'S' and has_sequence_privilege('anon', c.oid, pr.priv))::text = '127 / 12 / 60') then
    raise exception 'KONTROL: geri dönüş sonrası yetki durumu önceki envanterle aynı değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

notify pgrst, 'reload schema';
commit;
