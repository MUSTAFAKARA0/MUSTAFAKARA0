-- =============================================================================
-- Görev okuma politikası: müşteri koşulu küme olarak (supabase/pending/20270614000010_task_read_fast.sql, TQ) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- 1. satır TAMAM olmalı.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'tasks_read yeni tanımda (TQ), RLS açık, tek politika; görünürlük fonksiyonları ve customers politikaları bilinen tanımda' as kontrol, coalesce((select case
            when p.cmd <> 'SELECT' or p.permissive <> 'PERMISSIVE' or p.roles <> array['authenticated']::name[] then 'tanınmıyor'
            when md5(btrim(regexp_replace(p.qual, '\s+', ' ', 'g'))) = '3b9c1cb21cba664756f47a5084af62dc' then 'TS'
            when md5(btrim(regexp_replace(p.qual, '\s+', ' ', 'g'))) = 'f7d37b90d06c05e3c2183f50ddd7d814' then 'TQ'
            else 'tanınmıyor' end
          from pg_policies p where p.schemaname = 'public' and p.tablename = 'tasks' and p.policyname = 'tasks_read'), 'yok') as deger,
         case when coalesce((select case
            when p.cmd <> 'SELECT' or p.permissive <> 'PERMISSIVE' or p.roles <> array['authenticated']::name[] then 'tanınmıyor'
            when md5(btrim(regexp_replace(p.qual, '\s+', ' ', 'g'))) = '3b9c1cb21cba664756f47a5084af62dc' then 'TS'
            when md5(btrim(regexp_replace(p.qual, '\s+', ' ', 'g'))) = 'f7d37b90d06c05e3c2183f50ddd7d814' then 'TQ'
            else 'tanınmıyor' end
          from pg_policies p where p.schemaname = 'public' and p.tablename = 'tasks' and p.policyname = 'tasks_read'), 'yok') = 'TQ' and coalesce((select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.tasks')), false) and (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'tasks') = 1 and (coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_task_visible_for(uuid,uuid,uuid,uuid,uuid,uuid[],uuid[])')), 'yok') = 'f71ef695eca8a3f466dff6d4e5b364ad'
          and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_customer_visible(uuid)')), 'yok') = '23f79dfebc0a28c7b1da89f4d5751a71'
          and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_customer_linked(uuid)')), 'yok') = 'ed3ced2ebaabd9bb0f73dc61d1c99fe0'
          and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_linked_customer_ids()')), 'yok') = '21626630a2b5559546a054e314996f05') and (coalesce((select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.customers')), false)
          and (select coalesce(string_agg(concat_ws(':', p.policyname, p.permissive, p.cmd, p.roles::text, md5(btrim(regexp_replace(p.qual, '\s+', ' ', 'g')))), ',' order by p.policyname), '')
                 from pg_policies p where p.schemaname = 'public' and p.tablename = 'customers' and p.cmd in ('SELECT', 'ALL'))
              = 'crm_scope:RESTRICTIVE:ALL:{authenticated}:95ba050bc1689e93f29826527d806ee2,customers_read:PERMISSIVE:SELECT:{authenticated}:eeeb11fca86833ca18a63f0a505f3aad') then 'TAMAM' else 'HATA: beklenen durum değil; inceleyin (05 yalnız bilinen tanımı geri alır)' end as durum
  union all
  select 2, 'Görev / görev geçmişi sayısı (02 satır 2 ile karşılaştırın; 03 veriyi değiştirmez)', (select count(*) from public.tasks)::text || ' / ' || (select count(*) from public.task_events)::text, 'BİLGİ'
  union all
  select 3, 'karay_schema_version() (değişmemeli)', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ'
) kontroller
order by sira;
