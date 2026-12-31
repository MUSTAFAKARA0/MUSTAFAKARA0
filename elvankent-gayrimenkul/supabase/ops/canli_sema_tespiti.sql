-- =============================================================================
-- KI-23 · CANLI ŞEMA TESPİTİ — hangi migration'lar uygulanmış, hangileri eksik (YALNIZCA OKUR)
--
-- Tek bir SELECT; hiçbir tabloya, fonksiyona, ayara yazmaz; DDL/DML yoktur.
--   Supabase › SQL Editor › New query › yapıştır › Run   (proje adını kontrol edin)
--   psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f canli_sema_tespiti.sql
--
-- Her migration dosyası için YALNIZ o dosyanın oluşturduğu bir nesneye bakılır (tablo, fonksiyon, sütun, tür,
-- kova, kısıt ya da fonksiyon gövdesindeki ayırt edici ifade). Nesne yoksa sorgu hata vermez (to_regclass,
-- pg_proc, information_schema, query_to_xml ile dolaylı okuma). Kayıt içeriği, e-posta, ad ya da sayı YAZMAZ;
-- yalnız VAR/YOK ve sürüm bilgisi döner (çıktı paylaşılabilir).
--
-- Son satırlar: karay_schema_version(), supabase_migrations.schema_migrations özeti, ilk eksik migration ve
-- TUTARLILIK (eksikler listenin son kısmı mı; arada eksik varsa elle uygulanmış/kısmi şema olabilir).
-- Yerelde sınandı: tüm migration'lar + bekleyenler uygulanmış veritabanı ve canlı benzeri yığın (KI-23 belgesi).
-- =============================================================================
with checks(sira, dosya, kosul) as (
  values
  (1,  '20260922000001_schema.sql',                    to_regclass('public.districts') is not null and to_regclass('public.profiles') is not null),
  (2,  '20260922000002_security.sql',                  exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'submit_lead')),
  (3,  '20260922000003_storage.sql',                   exists (select 1 from storage.buckets where id = 'property-images')),
  (4,  '20260922000004_reference_data.sql',            to_regclass('public.cities') is not null
                                                       and (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.cities', false, true, '')))[1]::text::int > 0),
  (5,  '20260926000001_v2_enums.sql',                  to_regtype('public.listing_status') is not null),
  (6,  '20260926000002_v2_tenancy.sql',                to_regclass('public.organizations') is not null and to_regclass('public.subscriptions') is not null),
  (7,  '20260926000003_v2_properties.sql',             exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'properties_after_write')),
  (8,  '20260926000004_v2_crm.sql',                    to_regclass('public.leads') is not null),
  (9,  '20260926000005_v2_content.sql',                to_regclass('public.posts') is not null),
  (10, '20260926000006_v2_audit.sql',                  to_regclass('public.audit_logs') is not null),
  (11, '20260926000007_v2_security.sql',               exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'submit_lead')),
  (12, '20260926000008_v2_storage.sql',                exists (select 1 from storage.buckets where id = 'media-originals')),
  (13, '20260926000009_v2_reference_data.sql',         to_regclass('public.property_types') is not null
                                                       and (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.property_types', false, true, '')))[1]::text::int > 0),
  (14, '20260927000001_v2_platform_fixes.sql',         exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'organization_members_guard' and prosrc like '%v_super%')),
  (15, '20260928000001_stage3_notifications.sql',      to_regclass('public.notification_deliveries') is not null),
  (16, '20260928000002_stage3_mfa.sql',                exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'session_aal')),
  (17, '20260928000003_stage3_location_codes.sql',     exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'cities' and column_name = 'code')),
  (18, '20260929000001_platform_owner_isolation.sql',  exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'public_tenant')),
  (19, '20260930000001_session_context_and_indexes.sql', exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'session_context')),
  (20, '20260930000002_site_builder.sql',              to_regclass('public.site_configs') is not null and to_regclass('public.site_config_revisions') is not null),
  (21, '20261001000001_site_brand_publish.sql',        exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'site_apply_brand')),
  (22, '20261002000001_karay_platform.sql',            to_regclass('public.platform_settings') is not null),
  (23, '20261004000001_design_family_access.sql',      to_regclass('public.design_family_settings') is not null),
  (24, '20261005000001_office_site_management.sql',    exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'assert_site_editor')),
  (25, '20261006000001_brand_content_draft.sql',       exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'site_brand_columns')
                                                       and (xpath('/row/n/text()', query_to_xml('select (''service_area'' = any (public.site_brand_columns()))::int as n', false, true, '')))[1]::text = '1'),
  (26, '20261007000001_seo_draft.sql',                 exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'site_seo_brand_columns')),
  (27, '20261008000001_owner_invitations.sql',         to_regclass('public.organization_invitations') is not null),
  (28, '20261009000001_custom_domains.sql',            exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'domain_add')),
  (29, '20261010000001_password_reset_requests.sql',   exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'auth_password_reset_allowed')),
  (30, '20261011000001_customer_operations.sql',       to_regclass('public.platform_org_notes') is not null),
  (31, '20261018000001_karays_brand.sql',              exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings'
                                                                  and column_name = 'company_name' and column_default = '''KARAYS''::text')),
  -- Ek paketler (supabase/pending): VAR = uygulanmış, YOK = henüz uygulanmamış; ikisi de hata değildir
  (32, 'pending/20261025000001_quota_lock.sql',        exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'quota_lock')),
  (33, 'pending/20261025000002_ops02_subscription_limits.sql', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings' and column_name = 'enforce_subscription_limits')),
  (34, 'pending/20261026000001_media_quota_lock.sql',  exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'media_quota_check')),
  (35, 'pending/20261026000002_company_name_check.sql', exists (select 1 from pg_constraint where conname = 'platform_settings_company_name_plain')),
  (36, 'pending/20261027000001_media_finalize_rpc.sql', to_regclass('public.media_file_queue') is not null),
  (37, 'pending/20261027000002_media_column_privileges.sql', exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'media_assets_pending_shape')),
  (38, 'pending/20261027000003_media_storage_slots.sql', to_regclass('public.media_overwrite_window') is not null),
  (39, 'pending/20261031000001_media_stray_sweep.sql', exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'media_stray_objects')),
  (40, 'pending/20261108000001_media_size_guard.sql', exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'media_storage_size_guard')
                                                       and exists (select 1 from pg_trigger where tgname = 'media_storage_size_guard' and not tgisinternal and tgrelid = to_regclass('storage.objects'))),
  (41, 'pending/20261108000002_tenant_member_guard.sql', exists (select 1 from pg_trigger where tgname = 'organization_members_target_guard' and not tgisinternal)),
  (42, 'pending/20261108000003_license_no.sql', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'organization_settings' and column_name = 'license_no')),
  (43, 'pending/20261108000004_pilot_trial_end.sql', exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_set_trial_end')),
  (44, 'pending/20261108000005_org_setup.sql', to_regclass('public.organization_setup') is not null),
  (45, 'pending/20261124000001_tenant_hardening.sql', exists (select 1 from pg_trigger where tgname = 'leads_assignee_guard' and not tgisinternal)),
  (46, 'pending/20261206000001_platform_admin_mfa.sql', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings' and column_name = 'require_platform_admin_mfa')),
  (47, 'pending/20261207000001_subscription_entitlements.sql', to_regclass('public.subscription_payment_events') is not null),
  (48, 'pending/20261208000001_feature_matrix.sql', to_regclass('public.plan_features') is not null),
  (49, 'pending/20261209000001_customer_management.sql', to_regclass('public.crm_settings') is not null),
  (50, 'pending/20261215000001_sales_pipeline.sql', to_regclass('public.pipeline_stages') is not null),
  (51, 'pending/20261222000001_search_criteria.sql', to_regclass('public.search_criteria') is not null),
  (52, 'pending/20261229000001_tasks_today.sql', to_regclass('public.tasks') is not null),
  (53, 'pending/20270105000001_calendar_digest.sql', to_regclass('public.digest_runs') is not null),
  (54, 'pending/20270115000001_activity_integrity.sql', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings' and column_name = 'activity_integrity_since')),
  (55, 'pending/20270115000002_crm_analytics.sql', exists (select 1 from information_schema.routines where routine_schema = 'public' and routine_name = 'crm_analytics')),
  (56, 'pending/20270201000001_customer_assign.sql', exists (select 1 from information_schema.routines where routine_schema = 'public' and routine_name = 'crm_assign_customer')),
  (57, 'pending/20270208000001_match_core.sql', exists (select 1 from information_schema.routines where routine_schema = 'public' and routine_name = 'crm_match_for_criteria')),
  (58, 'pending/20270215000001_assignment_scope.sql', exists (select 1 from information_schema.routines where routine_schema = 'public' and routine_name = 'crm_manager_org_ids')),
  (59, 'pending/20270222000001_match_events.sql', to_regclass('public.match_events') is not null),
  (60, 'pending/20270301000001_presentations.sql', to_regclass('public.collection_events') is not null),
  (61, 'pending/20270308000001_task_scope.sql', exists (select 1 from information_schema.routines where routine_schema = 'public' and routine_name = 'crm_task_visible')),
  (62, 'pending/20270315000001_member_admin_guard.sql', exists (select 1 from information_schema.routines where routine_schema = 'public' and routine_name = 'organization_members_admin_guard')),
  (63, 'pending/20270322000001_task_notify_scope.sql', exists (select 1 from information_schema.routines where routine_schema = 'public' and routine_name = 'digest_task_visible')),
  (64, 'pending/20270329000001_privilege_cleanup.sql', exists (select 1 from information_schema.routines where routine_schema = 'public' and routine_name = 'privilege_audit')),
  (65, 'pending/20270405000001_member_invites.sql', exists (select 1 from information_schema.routines where routine_schema = 'public' and routine_name = 'member_invite_accept')),
  (66, 'pending/20270510000001_demand_radar.sql', exists (select 1 from information_schema.routines where routine_schema = 'public' and routine_name = 'crm_radar')),
  (67, 'pending/20270517000001_demand_radar_gap.sql', exists (select 1 from information_schema.routines where routine_schema = 'public' and routine_name = 'crm_radar_gap')),
  (68, 'pending/20270524000001_subscription_term.sql', exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_open_ended_orgs') and exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_set_org_plan' and prosrc like '%session_aal%' and prosrc like '%payment:%')),
  (69, 'pending/20270531000001_payment_provider.sql', to_regclass('public.org_billing_profiles') is not null
                                                       and exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_apply_payment_event' and prosrc like '%session_aal()) = ''aal2''%')
                                                       and exists (select 1 from pg_policy where polrelid = to_regclass('public.plan_provider_refs') and pg_get_expr(polqual, polrelid) like '%session_aal()%')),
  (70, 'pending/20270607000001_payment_manual_extension.sql', exists (select 1 from information_schema.routines where routine_schema = 'public' and routine_name = 'platform_extend_subscription')),
  (71, 'pending/20270614000001_lead_note_anonymize.sql', exists (select 1 from information_schema.routines where routine_schema = 'public' and routine_name = 'leads_lost_note_scrub')),
  (72, 'pending/20270614000002_social_url_scheme.sql', exists (select 1 from pg_trigger where tgname = 'organization_settings_social_url_guard' and tgrelid = to_regclass('public.organization_settings') and not tgisinternal)),
  (73, 'pending/20270614000003_password_flag_server_only.sql', exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'clear_password_change_required')
                                                       and not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'clear_password_change_required'
                                                                       and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute')))),
  (74, 'pending/20270614000004_password_flag_db_gate.sql', (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('user_org_ids', 'set_require_admin_mfa') and prosrc like '%password_change_required%') = 2
                                                       and exists (select 1 from pg_policy where polrelid = to_regclass('public.site_configs') and polname = 'site_configs_password_gate' and not polpermissive)),
  (75, 'pending/20270614000005_privacy_minimize.sql', exists (select 1 from pg_trigger where tgname = 'property_events_contact_hash_drop' and not tgisinternal and tgrelid = to_regclass('public.property_events'))
                                                       and exists (select 1 from pg_trigger where tgname = 'audit_logs_email_mask' and not tgisinternal and tgrelid = to_regclass('public.audit_logs'))),
  (76, 'pending/20270614000006_price_drop_rule.sql', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name = 'price_previous_currency') and to_regclass('public.property_public_prices') is not null
                                                       and exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'properties_before_write' and prosrc like '%price_previous_currency%')),
  (77, 'pending/20270614000007_trial_plan_change.sql', exists (select 1 from information_schema.routines where routine_schema = 'public' and routine_name = 'platform_change_trial_plan')),
  (78, 'pending/20270614000008_presentation_request_assign.sql', exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'present_request_appointment' and prosrc like '%SR: %')),
  (79, 'pending/20270614000009_list_indexes.sql', to_regclass('public.properties_org_updated_idx') is not null),
  (80, 'pending/20270614000010_task_read_fast.sql', exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'tasks' and policyname = 'tasks_read' and qual like '%created_by, NULL::uuid,%')),
  (81, 'pending/20270615000001_location_privacy.sql', to_regclass('public.property_parcels') is not null
                                                       and exists (select 1 from pg_trigger where tgname = 'zz_properties_public_location' and tgrelid = to_regclass('public.properties') and not tgisinternal)),
  (82, 'pending/20270615000002_form_safety.sql', exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'submit_lead' and prosrc like '%submitted_consent_at%')
                                                       and exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'auth_password_reset_allowed' and prosrc like '%karay.reset:%')),
  (83, 'pending/20270615000003_crm_integrity.sql', exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'crm_claim_lead' and prosrc like '%customer_assigned%')
                                                       and exists (select 1 from information_schema.routines where routine_schema = 'public' and routine_name = 'record_system_columns_guard')),
  (84, 'pending/20270615000004_platform_exposure.sql', exists (select 1 from information_schema.routines where routine_schema = 'public' and routine_name = 'branding_upload_allowed')
                                                       and exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'org_plan' and prosrc like '%pg_trigger_depth%')),
  (85, 'pending/20270616000001_location_data.sql', to_regclass('public.location_data_log') is not null),
  (86, 'pending/20270616000002_notification_audit_fix.sql', exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'audit_notification_settings' and prosrc like '%array_append(v_fields%')),
  (87, 'pending/20270616000003_site_visibility.sql', exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'active_org_ids' and prosrc like '%site_status%')),
  (88, 'pending/20270616000004_location_places.sql', to_regclass('public.missing_neighborhood_reports') is not null and to_regclass('public.neighborhood_aliases') is not null),
  (89, 'pending/20270617000001_site_only.sql', exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_set_site_only')),
  (90, 'pending/20270618000001_extension_type.sql', exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_extend_subscription_typed')
                                                       and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'subscription_payment_events' and column_name = 'extension_type')),
  (91, 'pending/20270619000001_payment_refund.sql', exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_add_refund') and to_regclass('public.audit_platform_actors') is not null),
  (92, 'pending/20270620000001_listing_fields.sql', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name = 'closed_on')
                                                       and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'properties' and policyname = 'properties_public_read' and qual like '%listing_closed_visible%')
                                                       and exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'present_get' and prosrc like '%listing_closed_visible%')),
  (93, 'pending/20270621000001_site_closed_guard.sql', exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'submit_lead' and prosrc like '%karay.form.org:%')
                                                       and exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'public_tenant_settings' and prosrc like '%active_org_ids%')),
  (94, 'pending/20270622000001_neighborhood_points.sql', to_regclass('public.neighborhood_points_log') is not null),
  (95, 'pending/20270623000001_fee_currency.sql', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name = 'deposit_currency')),
  (96, 'pending/20270624000001_listing_embeds.sql', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name = 'tour_ref')),
  (97, 'pending/20270625000001_task_repeat.sql', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tasks' and column_name = 'repeat_rule')),
  (98, 'pending/20270626000001_demand_radar_list.sql', exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'crm_radar_customers')),
  (99, 'pending/20270627000001_real_office_console.sql', exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_set_real_office'))
),
mig as (select * from checks where sira <= 31),
first_missing as (select min(sira) as s from mig where not kosul),
summary as (
  select
    (select s from first_missing) as ilk_eksik,
    (select count(*) from mig where not kosul) as eksik_sayisi,
    (select count(*) from mig where kosul and sira > coalesce((select s from first_missing), 999)) as eksikten_sonra_var
)
select sira, dosya, case when kosul then 'VAR' else 'YOK' end as durum,
       case when sira > 31 then 'ek paket (YOK ise henüz uygulanmamış)'
            when sira = 2 then 'nesneleri 20260926000007 ile tamamen değiştirildi; o dosyaya göre değerlendirilir'
            else '' end as not_
  from checks
union all
select 100, 'karay_schema_version()',
       case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok'
            else (xpath('/row/n/text()', query_to_xml('select public.karay_schema_version() as n', false, true, '')))[1]::text end, ''
union all
select 101, 'supabase_migrations.schema_migrations (kayıtlı sürüm sayısı · en yeni)',
       case when to_regclass('supabase_migrations.schema_migrations') is null then 'tablo yok (migration''lar SQL Editor ile uygulanmış olabilir)'
            else (xpath('/row/n/text()', query_to_xml('select count(*) || '' · '' || coalesce(max(version), ''boş'') as n from supabase_migrations.schema_migrations', false, true, '')))[1]::text end, ''
union all
select 102, 'İLK EKSİK migration',
       coalesce((select dosya from mig where sira = (select ilk_eksik from summary)), 'yok — 31 migration''ın hepsi var'), ''
union all
select 103, 'TUTARLILIK',
       case when (select eksik_sayisi from summary) = 0 then 'TAMAM: eksik yok'
            when (select eksikten_sonra_var from summary) = 0 then 'TAMAM: eksikler listenin son kısmı (' || (select eksik_sayisi from summary) || ' dosya); sırayla uygulanabilir'
            else 'DİKKAT: ilk eksikten sonra ' || (select eksikten_sonra_var from summary) || ' dosya VAR — kısmi/elle uygulanmış şema; sıra elle incelenmeli' end, ''
order by 1;
