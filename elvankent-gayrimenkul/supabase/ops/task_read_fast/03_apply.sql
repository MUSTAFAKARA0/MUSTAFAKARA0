-- =============================================================================
-- Görev okuma politikası: müşteri koşulu küme olarak (supabase/pending/20270614000010_task_read_fast.sql, TQ) — 3/5 UYGULAMA (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Yalnız tasks_read okuma politikası değişir; veri, yetki ve fonksiyon DEĞİŞMEZ (çok kısa tablo kilidi; lock_timeout 3 sn).
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 03_apply.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
set local search_path = public, extensions; -- politika metni (ve özeti) oturumun yoluna göre yazılır

do $koruma$
declare surum text;
begin
  if to_regprocedure('public.karay_schema_version()') is null then
    raise exception 'DUR: karay_schema_version() yok (önceki migration''lar eksik)';
  end if;
  execute 'select public.karay_schema_version()' into surum;
  if surum is null or surum < '20261018000001' then
    raise exception 'DUR: şema sürümü % — en az 20261018000001 gerekir', surum;
  end if;
  if coalesce((select case
            when p.cmd <> 'SELECT' or p.permissive <> 'PERMISSIVE' or p.roles <> array['authenticated']::name[] then 'tanınmıyor'
            when md5(btrim(regexp_replace(p.qual, '\s+', ' ', 'g'))) = '3b9c1cb21cba664756f47a5084af62dc' then 'TS'
            when md5(btrim(regexp_replace(p.qual, '\s+', ' ', 'g'))) = 'f7d37b90d06c05e3c2183f50ddd7d814' then 'TQ'
            else 'tanınmıyor' end
          from pg_policies p where p.schemaname = 'public' and p.tablename = 'tasks' and p.policyname = 'tasks_read'), 'yok') not in ('TS', 'TQ') then
    raise exception 'DUR: tasks_read bilinen tanımda değil (önce task_scope; politika elle değiştirilmişse inceleyin)';
  end if;
  if not (coalesce((select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.tasks')), false) and (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'tasks') = 1) then
    raise exception 'DUR: tasks tablosunda RLS kapalı ya da beklenmeyen politika var; inceleyin';
  end if;
  if not ((coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_task_visible_for(uuid,uuid,uuid,uuid,uuid,uuid[],uuid[])')), 'yok') = 'f71ef695eca8a3f466dff6d4e5b364ad'
          and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_customer_visible(uuid)')), 'yok') = '23f79dfebc0a28c7b1da89f4d5751a71'
          and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_customer_linked(uuid)')), 'yok') = 'ed3ced2ebaabd9bb0f73dc61d1c99fe0'
          and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_linked_customer_ids()')), 'yok') = '21626630a2b5559546a054e314996f05')) then
    raise exception 'DUR: görünürlük fonksiyonlarından biri bilinen tanımda değil; eşdeğerlik yeniden sınanmalı';
  end if;
  if not ((coalesce((select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.customers')), false)
          and (select coalesce(string_agg(concat_ws(':', p.policyname, p.permissive, p.cmd, p.roles::text, md5(btrim(regexp_replace(p.qual, '\s+', ' ', 'g')))), ',' order by p.policyname), '')
                 from pg_policies p where p.schemaname = 'public' and p.tablename = 'customers' and p.cmd in ('SELECT', 'ALL'))
              = 'crm_scope:RESTRICTIVE:ALL:{authenticated}:95ba050bc1689e93f29826527d806ee2,customers_read:PERMISSIVE:SELECT:{authenticated}:eeeb11fca86833ca18a63f0a505f3aad')) then
    raise exception 'DUR: customers okuma politikaları bilinen biçimde değil; eşdeğerlik yeniden sınanmalı';
  end if;
end
$koruma$;

-- ---- 20270614000010_task_read_fast ------------------------------------------------
drop policy if exists tasks_read on public.tasks;
create policy tasks_read on public.tasks for select to authenticated
  using (
    organization_id in (select public.user_org_ids('leads.read'))
    and organization_id in (select public.crm_task_org_ids(false))
    -- Sorumlu / oluşturan / havuz kuralı değişmez; müşteri koşulu (boş bırakılan 4. değer) aşağıda küme olarak uygulanır
    and public.crm_task_visible_for(organization_id, assigned_to, created_by, null::uuid, (select auth.uid()),
          (select array(select public.crm_all_org_ids())), (select array(select public.crm_pool_org_ids())))
    and (
      customer_id is null
      or organization_id in (select public.crm_all_org_ids())
      or exists (select 1 from public.customers c where c.id = tasks.customer_id)
    )
  );
-- ---- gövde sonu

do $kontrol$
begin
  if coalesce((select case
            when p.cmd <> 'SELECT' or p.permissive <> 'PERMISSIVE' or p.roles <> array['authenticated']::name[] then 'tanınmıyor'
            when md5(btrim(regexp_replace(p.qual, '\s+', ' ', 'g'))) = '3b9c1cb21cba664756f47a5084af62dc' then 'TS'
            when md5(btrim(regexp_replace(p.qual, '\s+', ' ', 'g'))) = 'f7d37b90d06c05e3c2183f50ddd7d814' then 'TQ'
            else 'tanınmıyor' end
          from pg_policies p where p.schemaname = 'public' and p.tablename = 'tasks' and p.policyname = 'tasks_read'), 'yok') <> 'TQ'
     or not (coalesce((select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.tasks')), false) and (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'tasks') = 1)
     or not (coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_task_visible_for(uuid,uuid,uuid,uuid,uuid,uuid[],uuid[])')), 'yok') = 'f71ef695eca8a3f466dff6d4e5b364ad'
          and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_customer_visible(uuid)')), 'yok') = '23f79dfebc0a28c7b1da89f4d5751a71'
          and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_customer_linked(uuid)')), 'yok') = 'ed3ced2ebaabd9bb0f73dc61d1c99fe0'
          and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_linked_customer_ids()')), 'yok') = '21626630a2b5559546a054e314996f05')
     or not (coalesce((select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.customers')), false)
          and (select coalesce(string_agg(concat_ws(':', p.policyname, p.permissive, p.cmd, p.roles::text, md5(btrim(regexp_replace(p.qual, '\s+', ' ', 'g')))), ',' order by p.policyname), '')
                 from pg_policies p where p.schemaname = 'public' and p.tablename = 'customers' and p.cmd in ('SELECT', 'ALL'))
              = 'crm_scope:RESTRICTIVE:ALL:{authenticated}:95ba050bc1689e93f29826527d806ee2,customers_read:PERMISSIVE:SELECT:{authenticated}:eeeb11fca86833ca18a63f0a505f3aad') then
    raise exception 'KONTROL: son durum beklenen değil (04 ile aynı ölçüt); işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

select (select count(*) from public.tasks)::text || ' / ' || (select count(*) from public.task_events)::text as gorev_ve_gecmis_sayisi;
