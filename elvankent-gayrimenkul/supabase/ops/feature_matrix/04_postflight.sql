-- =============================================================================
-- Merkezi özellik ve paket yetki matrisi (supabase/pending/20261208000001_feature_matrix.sql, P2-0, FM) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
with tohum (plan_id, feature_key) as (values
      ('baslangic', 'crm.leads'), ('baslangic', 'crm.customers'), ('baslangic', 'crm.appointments'),
      ('baslangic', 'crm.stages_standard'), ('baslangic', 'crm.requests'), ('baslangic', 'crm.stats_basic'),
      ('baslangic', 'analytics.engagement'), ('baslangic', 'domain.custom'),
      ('profesyonel', 'crm.leads'), ('profesyonel', 'crm.customers'), ('profesyonel', 'crm.appointments'),
      ('profesyonel', 'crm.stages_standard'), ('profesyonel', 'crm.requests'), ('profesyonel', 'crm.stats_basic'),
      ('profesyonel', 'crm.collections'), ('profesyonel', 'crm.kanban'), ('profesyonel', 'crm.stages_custom'),
      ('profesyonel', 'crm.timeline'), ('profesyonel', 'crm.tasks'), ('profesyonel', 'crm.calendar_advanced'),
      ('profesyonel', 'analytics.engagement'), ('profesyonel', 'analytics.conversion'), ('profesyonel', 'export.advanced'),
      ('profesyonel', 'pdf.brochure'), ('profesyonel', 'domain.custom'), ('profesyonel', 'match.core'),
      ('kurumsal', 'crm.leads'), ('kurumsal', 'crm.customers'), ('kurumsal', 'crm.appointments'),
      ('kurumsal', 'crm.stages_standard'), ('kurumsal', 'crm.requests'), ('kurumsal', 'crm.stats_basic'),
      ('kurumsal', 'crm.collections'), ('kurumsal', 'crm.kanban'), ('kurumsal', 'crm.stages_custom'),
      ('kurumsal', 'crm.timeline'), ('kurumsal', 'crm.tasks'), ('kurumsal', 'crm.calendar_advanced'),
      ('kurumsal', 'analytics.engagement'), ('kurumsal', 'analytics.conversion'), ('kurumsal', 'export.advanced'),
      ('kurumsal', 'pdf.brochure'), ('kurumsal', 'domain.custom'), ('kurumsal', 'match.core'),
      ('kurumsal', 'analytics.agent_performance'), ('kurumsal', 'reports.team')
     ),
     fm as (select (select x.n from xmltable('/table/row' passing query_to_xml('select enforce_feature_matrix::text as n from public.platform_settings where id', false, false, '') columns n text path 'n') x limit 1) as n),
     lock as (select (select x.n from xmltable('/table/row' passing query_to_xml('select restricted_edit_lock::text as n from public.platform_settings where id', false, false, '') columns n text path 'n') x limit 1) as n)
select sira, kontrol, deger, durum from (
  select 1 as sira, 'enforce_feature_matrix (matris bayrağı)' as kontrol,
         coalesce((select n from fm), 'sütun/satır yok') as deger,
         case when (select n from fm) = 'false' then 'TAMAM (kapalı: özellik kümesi bugünkü plan sütunlarından)'
              when (select n from fm) = 'true' then 'BİLGİ: açık (matris uygulanıyor)'
              else 'HATA: sütun yok' end as durum
  union all
  select 2, 'restricted_edit_lock (kısıtlıda düzenleme kilidi)', coalesce((select n from lock), 'sütun/satır yok'),
         case when (select n from lock) = 'false' then 'TAMAM (kapalı)'
              when (select n from lock) = 'true' then 'BİLGİ: açık'
              else 'HATA: sütun yok' end
  union all
  select 3, 'Tablolar (katalog, matris, ofis hakları, yayın bayrakları) ve RLS',
         (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('feature_catalog', 'plan_features', 'org_feature_grants', 'release_flags') and c.relrowsecurity)::text,
         case when (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('feature_catalog', 'plan_features', 'org_feature_grants', 'release_flags') and c.relrowsecurity) = 4 then 'TAMAM' else 'HATA' end
  union all
  select 4, 'Matris tohumu: Başlangıç / Profesyonel / Kurumsal özellik sayısı',
         (select count(*) from public.plan_features where plan_id = 'baslangic')::text || ' / ' || (select count(*) from public.plan_features where plan_id = 'profesyonel')::text || ' / ' || (select count(*) from public.plan_features where plan_id = 'kurumsal')::text,
         case when not exists (select 1 from tohum t where not exists (select 1 from public.plan_features pf where pf.plan_id = t.plan_id and pf.feature_key = t.feature_key))
              then 'TAMAM (ilk tohumun 46 satırı var; sonraki paketler satır ekler)' else 'HATA: ilk tohumdan satır eksik' end
  union all
  select 5, 'Koruma tetikleyicileri: paket (3) · düzenleme kilidi (7) · kota geri yükleme (1)',
         (select count(*) from pg_trigger t where t.tgname = 'aa1_feature_guard' and not t.tgisinternal and t.tgenabled = 'O' and t.tgrelid in (select c.oid from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('appointments', 'collections', 'collection_items')))::text || ' · ' || (select count(*) from pg_trigger t where t.tgname = 'aa2_entitlement_edit_guard' and not t.tgisinternal and t.tgenabled = 'O' and t.tgrelid in (select c.oid from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('properties', 'customers', 'leads', 'appointments', 'collections', 'collection_items', 'lead_activities')))::text || ' · ' || (select count(*) from pg_trigger t where t.tgname = 'aa3_quota_restore_guard' and not t.tgisinternal and t.tgenabled = 'O' and t.tgrelid in (select c.oid from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('properties')))::text,
         case when (select count(*) from pg_trigger t where t.tgname = 'aa1_feature_guard' and not t.tgisinternal and t.tgenabled = 'O' and t.tgrelid in (select c.oid from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('appointments', 'collections', 'collection_items'))) = 3 and (select count(*) from pg_trigger t where t.tgname = 'aa2_entitlement_edit_guard' and not t.tgisinternal and t.tgenabled = 'O' and t.tgrelid in (select c.oid from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('properties', 'customers', 'leads', 'appointments', 'collections', 'collection_items', 'lead_activities'))) = 7 and (select count(*) from pg_trigger t where t.tgname = 'aa3_quota_restore_guard' and not t.tgisinternal and t.tgenabled = 'O' and t.tgrelid in (select c.oid from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('properties'))) = 1 then 'TAMAM' else 'HATA' end
  union all
  select 6, 'org_feature_set_core(): security definer, boş search_path, gövde özeti',
         coalesce((select case when p.prosecdef then 'definer' else 'invoker' end || ' · ' || coalesce(array_to_string(p.proconfig, ','), 'ayar yok') || ' · ' || md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.org_feature_set_core(uuid)')), 'yok'),
         case when exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.org_feature_set_core(uuid)') and p.prosecdef and p.proconfig @> array['search_path=""'] and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = 'f03d234759c08375501933c27ecb79bb') then 'TAMAM' else 'HATA' end
  union all
  select 7, 'Yetkiler: iç fonksiyon istemciye kapalı · ziyaretçiye kapalı · matris yazılamaz',
         has_function_privilege('authenticated', 'public.org_feature_set_core(uuid)', 'execute')::text || ' · ' || has_function_privilege('anon', 'public.org_can(uuid,text,text)', 'execute')::text || ' · ' || has_table_privilege('authenticated', 'public.plan_features', 'insert')::text,
         case when not has_function_privilege('authenticated', 'public.org_feature_set_core(uuid)', 'execute') and not has_function_privilege('anon', 'public.org_can(uuid,text,text)', 'execute') and not has_table_privilege('authenticated', 'public.plan_features', 'insert') then 'TAMAM' else 'HATA' end
  union all
  select 8, 'Bayrak kapalıyken özellik kümesi bugünkü plan sütunlarıyla aynı (farklı kurum sayısı)',
         (select count(*) from public.organizations o
           where (select n from fm) = 'false'
             and (select coalesce(array_agg(f.feature_key order by f.feature_key), '{}') from public.org_feature_set_core(o.id) f where f.source <> 'grant' and f.writable)
                 is distinct from
                 (select coalesce(array_agg(k order by k), '{}') from (
                    select 'crm.leads' as k
                    union all select unnest(array['crm.appointments', 'crm.collections', 'crm.customers']) from public.org_plan(o.id) op where op.crm_enabled
                    union all select 'analytics.engagement' from public.org_plan(o.id) op where op.analytics_enabled
                    union all select 'pdf.brochure' from public.org_plan(o.id) op where op.pdf_enabled
                    union all select 'domain.custom' from public.org_plan(o.id) op where op.custom_domain_enabled) e))::text,
         case when (select n from fm) = 'true' then 'BİLGİ: matris açık (eşitlik beklenmez)'
              when (select count(*) from public.organizations o
                     where (select coalesce(array_agg(f.feature_key order by f.feature_key), '{}') from public.org_feature_set_core(o.id) f where f.source <> 'grant' and f.writable)
                           is distinct from
                           (select coalesce(array_agg(k order by k), '{}') from (
                              select 'crm.leads' as k
                              union all select unnest(array['crm.appointments', 'crm.collections', 'crm.customers']) from public.org_plan(o.id) op where op.crm_enabled
                              union all select 'analytics.engagement' from public.org_plan(o.id) op where op.analytics_enabled
                              union all select 'pdf.brochure' from public.org_plan(o.id) op where op.pdf_enabled
                              union all select 'domain.custom' from public.org_plan(o.id) op where op.custom_domain_enabled) e)) = 0
              then 'TAMAM (davranış değişmedi)' else 'HATA: eski kip bugünkü haklardan farklı' end
  union all
  select 10, 'CRM tutarlılığı: plans.crm_enabled ile matristeki randevu hakkı (P1-C aa0 bu sütunu okur)',
         (select string_agg(p.id || ':' || p.crm_enabled::text || '/' || exists (select 1 from public.plan_features pf where pf.plan_id = p.id and pf.feature_key = 'crm.appointments')::text, ' · ' order by p.sort_order) from public.plans p where p.id in ('baslangic', 'profesyonel', 'kurumsal')),
         case when (select n from fm) <> 'true' then 'BİLGİ: matris kapalı (eşitlik 06 ile sağlanır)'
              when exists (select 1 from public.plans p where p.id in ('baslangic', 'profesyonel', 'kurumsal') and p.crm_enabled <> exists (select 1 from public.plan_features pf where pf.plan_id = p.id and pf.feature_key = 'crm.appointments')) then 'HATA: matris açık ama sütun ile matris farklı (06 eksik)'
              else 'TAMAM' end
  union all
  select 9, 'karay_schema_version() (değişmemeli)',
         case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         'BİLGİ: 01 çıktısının 3. satırıyla aynı olmalı'
) kontroller
order by sira;
