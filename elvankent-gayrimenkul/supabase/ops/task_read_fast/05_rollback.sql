-- =============================================================================
-- Görev okuma politikası: müşteri koşulu küme olarak (supabase/pending/20270614000010_task_read_fast.sql, TQ) — 5/5 GERİ DÖNÜŞ (20270614000010_task_read_fast.sql'i geri alır)
--
-- tasks_read, task_scope (20270308000001_task_scope.sql) tanımına BİREBİR döner. Yalnızca onayla.
-- Görünürlük aynı kalır; görev listesi ve satış analitiği eski (yavaş) yolla çalışır. Hiçbir veri silinmez.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

drop policy if exists tasks_read on public.tasks;
create policy tasks_read on public.tasks for select to authenticated
  using (
    organization_id in (select public.user_org_ids('leads.read'))
    and organization_id in (select public.crm_task_org_ids(false))
    and public.crm_task_visible_for(organization_id, assigned_to, created_by, customer_id, (select auth.uid()),
          (select array(select public.crm_all_org_ids())), (select array(select public.crm_pool_org_ids())))
  );

commit;
