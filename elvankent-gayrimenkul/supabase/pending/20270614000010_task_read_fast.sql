-- =============================================================================
-- Görev okuma politikası: müşteri koşulu küme olarak (TQ)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya uygulanmaz. Yayına sahibin yazılı onayı ve
-- supabase/ops/task_read_fast/ betikleriyle alınır. Ön koşul: task_scope (TS).
--
-- Önce: tasks_read, danışmanın görünür her müşterili görevi için crm_customer_visible() fonksiyonunu ayrı ayrı çağırıyordu.
-- Fonksiyon her çağrıda yeniden planlanır (görev başına ~10 ms): görev listesi ve satış analitiği görev sayısıyla doğru
-- orantılı yavaşlıyordu.
-- Şimdi: aynı koşul customers tablosunun kendi okuma politikasıyla (customers_read ve crm_scope) uygulanır; o politikanın
-- ofis ve müşteri kümeleri sorgu başına bir kez hesaplanır, satır başına yalnız anahtar araması kalır.
--
-- Görünürlük DEĞİŞMEZ: crm_customer_visible() ile customers okuma politikası aynı koşullardır. Kural
--   tümü VEYA (ilişkili VE (müşterisiz VEYA müşteri görünür))
-- biçiminden eşdeğeri olan
--   (tümü VEYA ilişkili) VE (müşterisiz VEYA tümü VEYA müşteri görünür)
-- biçimine geçer. Kanıt: tests/security/task-read-policy.test.mjs iki politikada da aynı sonucu verir. customers okuma
-- politikası ya da crm_customer_visible() değiştirilirse ikisi birlikte değiştirilmelidir (testin TQ-02 adımı ayrışmayı yakalar).
--
-- Değişmeyenler: tablo, veri, yetki, fonksiyonlar ve yazma yolu (crm_save_task, crm_set_task_status). task_events okuması
-- görev politikasını izlediği için o da hızlanır. Kod sırası serbest. Tekrar çalıştırılabilir.
--
-- GERİ DÖNÜŞ: tasks_read, TS tanımına BİREBİR döndürülür (supabase/ops/task_read_fast/05_rollback.sql):
--   drop policy if exists tasks_read on public.tasks;
--   create policy tasks_read … (20270308000001_task_scope.sql)
-- =============================================================================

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
