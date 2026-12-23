-- =============================================================================
-- Görev okuma politikası: müşteri koşulu küme olarak (supabase/pending/20270614000010_task_read_fast.sql, TQ) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- 1. satır TAMAM olmalı.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'tasks_read yeni tanımda (TQ), tek politika; görünürlük fonksiyonları ve customers politikaları bilinen tanımda' as kontrol, coalesce((select case
            when p.qual like '%crm_task_visible_for(organization_id, assigned_to, created_by, customer_id,%' then 'TS'
            when p.qual like '%crm_task_visible_for(organization_id, assigned_to, created_by, NULL::uuid,%' and p.qual like '%customers c%' and p.qual like '%(c.id = tasks.customer_id)%'
                 and p.qual like '%user_org_ids(''leads.read''::text)%' and p.qual like '%crm_task_org_ids(false)%' then 'TQ'
            else 'tanınmıyor' end
          from pg_policies p where p.schemaname = 'public' and p.tablename = 'tasks' and p.policyname = 'tasks_read'
           and p.cmd = 'SELECT' and p.permissive = 'PERMISSIVE' and p.roles = array['authenticated']::name[]), 'yok') as deger,
         case when coalesce((select case
            when p.qual like '%crm_task_visible_for(organization_id, assigned_to, created_by, customer_id,%' then 'TS'
            when p.qual like '%crm_task_visible_for(organization_id, assigned_to, created_by, NULL::uuid,%' and p.qual like '%customers c%' and p.qual like '%(c.id = tasks.customer_id)%'
                 and p.qual like '%user_org_ids(''leads.read''::text)%' and p.qual like '%crm_task_org_ids(false)%' then 'TQ'
            else 'tanınmıyor' end
          from pg_policies p where p.schemaname = 'public' and p.tablename = 'tasks' and p.policyname = 'tasks_read'
           and p.cmd = 'SELECT' and p.permissive = 'PERMISSIVE' and p.roles = array['authenticated']::name[]), 'yok') = 'TQ' and (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'tasks') = 1 and (coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_task_visible_for(uuid,uuid,uuid,uuid,uuid,uuid[],uuid[])')), 'yok') = 'f71ef695eca8a3f466dff6d4e5b364ad'
          and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_customer_visible(uuid)')), 'yok') = '23f79dfebc0a28c7b1da89f4d5751a71'
          and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_customer_linked(uuid)')), 'yok') = 'ed3ced2ebaabd9bb0f73dc61d1c99fe0'
          and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_linked_customer_ids()')), 'yok') = '21626630a2b5559546a054e314996f05') and (coalesce((select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.customers')), false)
          and (select coalesce(string_agg(p.policyname || ':' || p.permissive || ':' || p.cmd, ',' order by p.policyname), '') from pg_policies p
                where p.schemaname = 'public' and p.tablename = 'customers' and p.cmd in ('SELECT', 'ALL')) = 'crm_scope:RESTRICTIVE:ALL,customers_read:PERMISSIVE:SELECT'
          and (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'customers' and p.policyname = 'crm_scope' and p.qual like '%crm_all_org_ids()%'
                and p.qual like '%assigned_to = ( SELECT %uid()%' and p.qual like '%crm_pool_org_ids()%' and p.qual like '%crm_linked_customer_ids()%') = 1
          and (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'customers' and p.policyname = 'customers_read' and p.qual like '%user_org_ids(''leads.read''::text)%') = 1) then 'TAMAM' else 'HATA: beklenen durum değil (05 ile geri alın ya da inceleyin)' end as durum
  union all
  select 2, 'Görev / görev geçmişi sayısı (02 satır 2 ile karşılaştırın; 03 veriyi değiştirmez)', (select count(*) from public.tasks)::text || ' / ' || (select count(*) from public.task_events)::text, 'BİLGİ'
  union all
  select 3, 'karay_schema_version() (değişmemeli)', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ'
) kontroller
order by sira;
