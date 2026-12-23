-- =============================================================================
-- Görev okuma politikası: müşteri koşulu küme olarak (supabase/pending/20270614000010_task_read_fast.sql, TQ) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Çıktının TAMAMINI saklayın. "durum" sütununda DUR varsa 03 UYGULANMAZ. Kişi verisi yazdırılmaz.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)' else 'İşaret yok (canlı ya da işaretsiz kopya)' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu?' as durum
  union all
  select 2, 'Şema sürümü — karay_schema_version()  [KAYDET]', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         case when to_regprocedure('public.karay_schema_version()') is not null and case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end >= '20261018000001' then 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' else 'DUR: şema sürümü en az 20261018000001 olmalı' end
  union all
  select 3, 'tasks_read politikası (TS = task_scope tanımı, TQ = bu değişiklik)  [KAYDET]', coalesce((select case
            when p.qual like '%crm_task_visible_for(organization_id, assigned_to, created_by, customer_id,%' then 'TS'
            when p.qual like '%crm_task_visible_for(organization_id, assigned_to, created_by, NULL::uuid,%' and p.qual like '%customers c%' and p.qual like '%(c.id = tasks.customer_id)%'
                 and p.qual like '%user_org_ids(''leads.read''::text)%' and p.qual like '%crm_task_org_ids(false)%' then 'TQ'
            else 'tanınmıyor' end
          from pg_policies p where p.schemaname = 'public' and p.tablename = 'tasks' and p.policyname = 'tasks_read'
           and p.cmd = 'SELECT' and p.permissive = 'PERMISSIVE' and p.roles = array['authenticated']::name[]), 'yok'),
         case coalesce((select case
            when p.qual like '%crm_task_visible_for(organization_id, assigned_to, created_by, customer_id,%' then 'TS'
            when p.qual like '%crm_task_visible_for(organization_id, assigned_to, created_by, NULL::uuid,%' and p.qual like '%customers c%' and p.qual like '%(c.id = tasks.customer_id)%'
                 and p.qual like '%user_org_ids(''leads.read''::text)%' and p.qual like '%crm_task_org_ids(false)%' then 'TQ'
            else 'tanınmıyor' end
          from pg_policies p where p.schemaname = 'public' and p.tablename = 'tasks' and p.policyname = 'tasks_read'
           and p.cmd = 'SELECT' and p.permissive = 'PERMISSIVE' and p.roles = array['authenticated']::name[]), 'yok') when 'TS' then 'TAMAM' when 'TQ' then 'BİLGİ: zaten uygulanmış; 03 zararsız' else 'DUR: önce task_scope runbook''u (ya da politika elle değiştirilmiş; inceleyin)' end
  union all
  select 4, 'tasks tablosunda başka politika yok', ((select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'tasks') = 1)::text, case when (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'tasks') = 1 then 'TAMAM' else 'DUR: beklenmeyen politika; inceleyin' end
  union all
  select 5, 'Eşdeğerlik koşulu: görev ve müşteri görünürlük fonksiyonları bilinen tanımda (4)', ((coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_task_visible_for(uuid,uuid,uuid,uuid,uuid,uuid[],uuid[])')), 'yok') = 'f71ef695eca8a3f466dff6d4e5b364ad'
          and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_customer_visible(uuid)')), 'yok') = '23f79dfebc0a28c7b1da89f4d5751a71'
          and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_customer_linked(uuid)')), 'yok') = 'ed3ced2ebaabd9bb0f73dc61d1c99fe0'
          and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_linked_customer_ids()')), 'yok') = '21626630a2b5559546a054e314996f05'))::text,
         case when (coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_task_visible_for(uuid,uuid,uuid,uuid,uuid,uuid[],uuid[])')), 'yok') = 'f71ef695eca8a3f466dff6d4e5b364ad'
          and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_customer_visible(uuid)')), 'yok') = '23f79dfebc0a28c7b1da89f4d5751a71'
          and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_customer_linked(uuid)')), 'yok') = 'ed3ced2ebaabd9bb0f73dc61d1c99fe0'
          and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_linked_customer_ids()')), 'yok') = '21626630a2b5559546a054e314996f05') then 'TAMAM' else 'DUR: görünürlük fonksiyonlarından biri değişmiş; eşdeğerlik yeniden sınanmalı' end
  union all
  select 6, 'Eşdeğerlik koşulu: customers okuma politikaları (customers_read, crm_scope) bilinen biçimde', ((coalesce((select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.customers')), false)
          and (select coalesce(string_agg(p.policyname || ':' || p.permissive || ':' || p.cmd, ',' order by p.policyname), '') from pg_policies p
                where p.schemaname = 'public' and p.tablename = 'customers' and p.cmd in ('SELECT', 'ALL')) = 'crm_scope:RESTRICTIVE:ALL,customers_read:PERMISSIVE:SELECT'
          and (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'customers' and p.policyname = 'crm_scope' and p.qual like '%crm_all_org_ids()%'
                and p.qual like '%assigned_to = ( SELECT %uid()%' and p.qual like '%crm_pool_org_ids()%' and p.qual like '%crm_linked_customer_ids()%') = 1
          and (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'customers' and p.policyname = 'customers_read' and p.qual like '%user_org_ids(''leads.read''::text)%') = 1))::text,
         case when (coalesce((select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.customers')), false)
          and (select coalesce(string_agg(p.policyname || ':' || p.permissive || ':' || p.cmd, ',' order by p.policyname), '') from pg_policies p
                where p.schemaname = 'public' and p.tablename = 'customers' and p.cmd in ('SELECT', 'ALL')) = 'crm_scope:RESTRICTIVE:ALL,customers_read:PERMISSIVE:SELECT'
          and (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'customers' and p.policyname = 'crm_scope' and p.qual like '%crm_all_org_ids()%'
                and p.qual like '%assigned_to = ( SELECT %uid()%' and p.qual like '%crm_pool_org_ids()%' and p.qual like '%crm_linked_customer_ids()%') = 1
          and (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'customers' and p.policyname = 'customers_read' and p.qual like '%user_org_ids(''leads.read''::text)%') = 1) then 'TAMAM' else 'DUR: customers okuma politikaları değişmiş; eşdeğerlik yeniden sınanmalı' end
  union all
  select 7, 'Görev / görev geçmişi sayısı (veri değişmez)', (select count(*) from public.tasks)::text || ' / ' || (select count(*) from public.task_events)::text, 'BİLGİ'
  union all
  select 8, '1 dakikadan uzun açık işlem', (select count(*) from pg_stat_activity where backend_type = 'client backend' and xact_start < now() - interval '1 minute' and pid <> pg_backend_pid())::text,
         case when (select count(*) from pg_stat_activity where backend_type = 'client backend' and xact_start < now() - interval '1 minute' and pid <> pg_backend_pid()) = 0 then 'TAMAM' else 'DUR: uzun işlem tablo kilidini (55P03) bekletir; bitmesini bekleyin' end
) kontroller
order by sira;
