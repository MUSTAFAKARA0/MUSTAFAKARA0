-- =============================================================================
-- Görev okuma politikası: müşteri koşulu küme olarak (supabase/pending/20270614000010_task_read_fast.sql, TQ) — 5/5 GERİ DÖNÜŞ (20270614000010_task_read_fast.sql'i geri alır)
--
-- tasks_read, task_scope (20270308000001_task_scope.sql) tanımına BİREBİR döner. Yalnızca onayla.
-- tasks_read bilinen iki tanımdan (TS, TQ) birinde değilse ya da RLS kapalıysa DUR der ve politikaya dokunmaz.
-- Görünürlük aynı kalır; görev listesi ve satış analitiği eski (yavaş) yolla çalışır. Hiçbir veri silinmez.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
set local search_path = public, extensions; -- politika metni (ve özeti) oturumun yoluna göre yazılır

do $koruma$
begin
  if coalesce((select case
            when p.cmd <> 'SELECT' or p.permissive <> 'PERMISSIVE' or p.roles <> array['authenticated']::name[] then 'tanınmıyor'
            when md5(btrim(regexp_replace(p.qual, '\s+', ' ', 'g'))) = '3b9c1cb21cba664756f47a5084af62dc' then 'TS'
            when md5(btrim(regexp_replace(p.qual, '\s+', ' ', 'g'))) = 'f7d37b90d06c05e3c2183f50ddd7d814' then 'TQ'
            else 'tanınmıyor' end
          from pg_policies p where p.schemaname = 'public' and p.tablename = 'tasks' and p.policyname = 'tasks_read'), 'yok') not in ('TS', 'TQ') then
    raise exception 'DUR: tasks_read bilinen tanımda değil (elle değiştirilmiş olabilir); 05 onu silmez, önce inceleyin';
  end if;
  if not coalesce((select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.tasks')), false) then
    raise exception 'DUR: tasks tablosunda RLS kapalı; politikalar uygulanmıyor, önce inceleyin';
  end if;
end
$koruma$;

drop policy if exists tasks_read on public.tasks;
create policy tasks_read on public.tasks for select to authenticated
  using (
    organization_id in (select public.user_org_ids('leads.read'))
    and organization_id in (select public.crm_task_org_ids(false))
    and public.crm_task_visible_for(organization_id, assigned_to, created_by, customer_id, (select auth.uid()),
          (select array(select public.crm_all_org_ids())), (select array(select public.crm_pool_org_ids())))
  );

do $kontrol$
begin
  if coalesce((select case
            when p.cmd <> 'SELECT' or p.permissive <> 'PERMISSIVE' or p.roles <> array['authenticated']::name[] then 'tanınmıyor'
            when md5(btrim(regexp_replace(p.qual, '\s+', ' ', 'g'))) = '3b9c1cb21cba664756f47a5084af62dc' then 'TS'
            when md5(btrim(regexp_replace(p.qual, '\s+', ' ', 'g'))) = 'f7d37b90d06c05e3c2183f50ddd7d814' then 'TQ'
            else 'tanınmıyor' end
          from pg_policies p where p.schemaname = 'public' and p.tablename = 'tasks' and p.policyname = 'tasks_read'), 'yok') <> 'TS' then
    raise exception 'KONTROL: tasks_read task_scope tanımına dönmedi; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
