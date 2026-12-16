-- =============================================================================
-- Görev bildirimi ve sabah özeti: görev görünürlüğüyle aynı kural (TN) — G-6
--
-- Önce: crm_sync_my_notifications (P2-C1) ve digest_compose (P2-C2) görevleri yalnız "sorumlu = kullanıcı" ile seçiyordu.
--   Müşterisi başka danışmana devredilen ama görevde sorumlu kalan danışman, artık okuyamadığı görev (G-1) için hatırlatma /
--   bugün / gecikme bildirimi satırı ve sabah özetinde sayı almaya devam ediyordu. Görev başlığı ve müşteri adı sızmıyordu;
--   sızan bilgi "o müşteriye bağlı bir görev var ve zamanı şu" idi (ofis içi).
-- Şimdi:
--   Bildirim   Yeni bildirim yalnız crm_task_visible_for (tasks_read politikasıyla AYNI kural) geçen görev için üretilir.
--              Müşteri koşulu satır başına değil küme olarak hesaplanır (crm_visible_customer_ids: crm_customer_visible'ın
--              küme hâli; her panel açılışında çalıştığı için).
--              Daha önce üretilmiş, görevi artık görünmeyen görev bildirimleri eşitlemede çağıranın kendi satırlarından
--              silinir; okunmamış sayı da buna göre döner.
--   Atama      "Size görev atandı" bildirimi (tasks_after_write) yalnız sorumlunun görebileceği görev için üretilir
--              (crm_task_visible_to_user; sorumlu açık parametredir, oturuma bağlı değildir). Görevi göremeyecek
--              danışmana atamada bildirim satırı hiç oluşmaz.
--   Sabah özeti  Üç görev sayısı, alıcının görebildiği görevlerle sınırlanır: public.digest_task_visible (kimlik taklidi
--              yok; alıcı açık parametredir). Kural crm_customer_visible ile aynıdır: "tümünü gören" (sahip / yönetici /
--              görünürlük "Tümü") ya da müşterisiz görev ya da müşteri alıcıya atanmış / havuzda (havuz açıksa) / alıcının
--              açık talebi ya da etkin randevusu var.
--
-- Değişmeyenler: tablo, sütun, tetikleyici tanımı, politika, paket ve abonelik kuralları; talep / randevu sayıları; sahip / yönetici ve "Tümü" görünürlüğündeki danışman davranışı.
-- Görev, müşteri ve talep verisi değişmez. Ön koşul: tasks_today, calendar_digest, task_scope.
--
-- GERİ DÖNÜŞ: crm_sync_my_notifications ve tasks_after_write P2-C1, digest_compose P2-C2 tanımına BİREBİR döndürülür
-- (supabase/ops/task_notify_scope/05_rollback.sql); ardından:
--   drop function if exists public.crm_task_visible_to_user(uuid, uuid, uuid);
--   drop function if exists public.digest_task_visible(uuid, uuid, uuid, boolean, boolean);
--   drop function if exists public.crm_visible_customer_ids(uuid[]);
-- =============================================================================

-- Sabah özeti için görev görünürlüğü: alıcı açık parametre (oturum yok). Yalnız digest_compose çağırır (fonksiyon sahibiyle).
-- Kural crm_task_visible_for + crm_customer_visible ile aynıdır; özet yalnız alıcıya ATANMIŞ görevleri saydığı için
-- "sorumlu / oluşturan / havuz" koşulu zaten sağlanır, burada kalan müşteri koşulu denetlenir. NULL dönmez.
create or replace function public.digest_task_visible(p_org uuid, p_customer uuid, p_user uuid, p_all boolean, p_pool boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    p_all
    or p_customer is null
    or exists (
      select 1 from public.customers c
       where c.id = p_customer and c.organization_id = p_org
         and (
           c.assigned_to = p_user
           or (c.assigned_to is null and p_pool)
           or exists (select 1 from public.leads l
                       where l.customer_id = c.id and l.deleted_at is null and l.assigned_to = p_user
                         and l.status not in ('closed', 'cancelled'))
           or exists (select 1 from public.appointments a
                       where a.customer_id = c.id and a.assigned_to = p_user and a.status in ('requested', 'confirmed'))
         )
    ), false);
$$;
revoke all on function public.digest_task_visible(uuid, uuid, uuid, boolean, boolean) from public, anon, authenticated, service_role;

-- crm_customer_visible'ın KÜME hâli: verilen müşteri kimliklerinden çağıranın görebildikleri. Koşullar crm_customer_visible
-- ve customers.crm_scope politikasıyla aynıdır; sorgu başına bir kez hesaplanır (satır başına fonksiyon çağrısı yok).
-- Çağırana yalnız zaten okuyabildiği müşterilerin kimliğini döndürür (yeni bilgi vermez).
create or replace function public.crm_visible_customer_ids(p_ids uuid[])
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id from public.customers c
   where c.id = any (p_ids)
     and c.organization_id in (select public.user_org_ids('leads.read'))
     and (
       c.organization_id in (select public.crm_all_org_ids())
       or c.assigned_to = (select auth.uid())
       or (c.assigned_to is null and c.organization_id in (select public.crm_pool_org_ids()))
       or c.id in (select public.crm_linked_customer_ids())
     );
$$;
revoke all on function public.crm_visible_customer_ids(uuid[]) from public, anon;
grant execute on function public.crm_visible_customer_ids(uuid[]) to authenticated;

-- Görevin SORUMLUSU görevi görebilir mi (oturumsuz; sorumlu açık parametre). Atama bildirimi için tetikleyici çağırır.
-- Sorumlu etkin üye olmalı ve rolü müşteri / talep okuyabilmeli; "tümünü gören" (sahip / yönetici / görünürlük "Tümü") ve
-- havuz (görünürlük "Kendi + havuz") crm_all_org_ids / crm_pool_org_ids ile aynı ölçütle hesaplanır; müşteri koşulu
-- digest_task_visible'dadır. Oturumun doğrulama düzeyine (AAL) bağlı değildir. NULL dönmez.
create or replace function public.crm_task_visible_to_user(p_org uuid, p_customer uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select public.digest_task_visible(
             p_org, p_customer, p_user,
             m.role in ('owner', 'admin') or coalesce(s.agent_scope, 'own') = 'all',
             coalesce(s.agent_scope, 'own') = 'own_pool')
      from public.organization_members m
      left join public.crm_settings s on s.organization_id = m.organization_id
     where m.organization_id = p_org and m.user_id = p_user and m.status = 'active'
       and exists (select 1 from public.role_permissions rp where rp.role = m.role and rp.permission = 'leads.read')
  ), false);
$$;
revoke all on function public.crm_task_visible_to_user(uuid, uuid, uuid) from public, anon, authenticated, service_role;

-- Görev atandı bildirimi + silinen görevin bildirimleri (P2-C1); G-6: yalnız sorumlunun görebileceği görev için
create or replace function public.tasks_after_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.notifications n where n.entity_id = old.id and n.kind like 'task\_%';
    return null;
  end if;
  if new.assigned_to is not null and new.status = 'open'
     and new.assigned_to is distinct from (select auth.uid())
     and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to)
     -- G-6: sorumlu görevi göremeyecekse (müşterisi başkasında) atama bildirimi üretilmez
     and public.crm_task_visible_to_user(new.organization_id, new.customer_id, new.assigned_to) then
    insert into public.notifications (organization_id, user_id, kind, entity_id, dedupe_key, actor_id)
    values (new.organization_id, new.assigned_to, 'task_assigned', new.id, 'task_assigned:' || new.id || ':' || new.version, (select auth.uid()))
    on conflict (user_id, dedupe_key) do nothing;
  end if;
  return null;
end;
$$;
revoke all on function public.tasks_after_write() from public, anon, authenticated;

create or replace function public.crm_sync_my_notifications()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_today date := public.crm_local_date(now());
  v_n integer;
  v_all uuid[];
  v_pool uuid[];
  v_vis uuid[];
  v_read uuid[];
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- Görünürlük kümeleri çağrı başına bir kez hesaplanır; kural okuma politikasıyla AYNI (crm_task_visible_for).
  -- Müşteri koşulu: çağırana atanmış açık görevlerin ve var olan görev bildirimlerinin müşterilerinden görebildikleri.
  v_all := array(select public.crm_all_org_ids());
  v_pool := array(select public.crm_pool_org_ids());
  v_read := array(select public.user_org_ids('leads.read'));
  v_vis := array(select public.crm_visible_customer_ids(array(
    select t.customer_id from public.tasks t
     where t.customer_id is not null
       and ((t.assigned_to = v_uid and t.status = 'open')
            or t.id in (select n.entity_id from public.notifications n where n.user_id = v_uid and n.kind like 'task\_%')))));
  insert into public.notifications (organization_id, user_id, kind, entity_id, dedupe_key)
  select t.organization_id, v_uid, x.kind, t.id, x.kind || ':' || t.id || ':' || x.stamp
    from public.tasks t
    cross join lateral (
      select 'task_reminder'::text as kind, extract(epoch from t.remind_at)::bigint::text as stamp
       where t.remind_at is not null and t.remind_at <= now() and t.remind_at > now() - interval '7 days'
      union all
      -- Gecikme: görev başına son tarih değişmedikçe bir kez (her gün yeniden değil)
      select 'task_overdue', extract(epoch from t.due_at)::bigint::text
       where t.due_at is not null
         and ((t.all_day and public.crm_local_date(t.due_at) < v_today) or (not t.all_day and t.due_at < now()))
      union all
      select 'task_due', v_today::text
       where t.due_at is not null and public.crm_local_date(t.due_at) = v_today
         and (t.all_day or t.due_at >= now())
    ) x
   where t.assigned_to = v_uid and t.status = 'open'
     and t.organization_id in (select public.crm_task_org_ids(false))
     and t.organization_id in (select public.user_org_ids('leads.read'))
     -- G-6: artık göremediği görev (müşterisi devredilmiş) için bildirim üretilmez
     and public.crm_task_visible_for(t.organization_id, t.assigned_to, t.created_by, null, v_uid, v_all, v_pool)
     and (t.organization_id = any (v_all) or t.customer_id is null or t.customer_id = any (v_vis))
     -- Var olan bildirim sınırdan önce elenir: eski gecikmeler yeni hatırlatmaları açlıkta bırakmaz
     and not exists (select 1 from public.notifications n where n.user_id = v_uid and n.dedupe_key = x.kind || ':' || t.id || ':' || x.stamp)
   order by t.due_at desc nulls last
   limit 200
  on conflict (user_id, dedupe_key) do nothing;

  delete from public.notifications n
   where n.user_id = v_uid
     and ((n.read_at is not null and n.read_at < now() - interval '30 days') or n.created_at < now() - interval '90 days');

  -- G-6: daha önce üretilmiş olup görevi artık göremediği bildirimler kaldırılır (görev durur; yalnız çağıranın kendi
  -- bildirim satırı silinir). Erişim geri gelirse zamanlı bildirimler yeniden üretilir.
  -- Yalnız çağıranın O ANDA müşteri / talep okuyabildiği ofisler değerlendirilir (v_read): oturum geçici olarak yetkisiz
  -- göründüğünde (iki adımlı doğrulama tamamlanmamış oturum, askıdaki ofis) görünürlük hesaplanamaz ve hiçbir şey silinmez.
  delete from public.notifications n
   where n.user_id = v_uid
     and n.kind like 'task\_%'
     and exists (select 1 from public.tasks t
                  where t.id = n.entity_id
                    and t.organization_id = any (v_read)
                    and not (public.crm_task_visible_for(t.organization_id, t.assigned_to, t.created_by, null, v_uid, v_all, v_pool)
                             and (t.organization_id = any (v_all) or t.customer_id is null or t.customer_id = any (v_vis))));

  select count(*) into v_n from public.notifications n
   where n.user_id = v_uid and n.read_at is null
     and n.organization_id in (select public.member_org_ids())
     and (n.kind not like 'task\_%' or n.organization_id in (select public.crm_task_org_ids(false)));
  return v_n;
end;
$$;
revoke all on function public.crm_sync_my_notifications() from public, anon;
grant execute on function public.crm_sync_my_notifications() to authenticated;

create or replace function public.digest_compose(p_run bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.digest_runs;
  v_today date;
  v_start timestamptz;
  v_end timestamptz;
  v_tasks boolean;
  v_leads boolean;
  v_appts boolean;
  v_all boolean;
  v_pool boolean;
  v_role text;
  v_scope text;
  v jsonb;
begin
  select * into r from public.digest_runs d where d.id = p_run and d.status = 'sending';
  if not found or not public.digest_eligible(r.user_id, r.organization_id) then
    return null;
  end if;
  -- Kimlik taklidi YOK: yetki ve görünürlük açık kullanıcıyla hesaplanır (oturum AAL'sine bağlı yardımcılar kullanılmaz;
  -- iki adımlı doğrulamalı sahip / yöneticiler de özet alır). Ölçütler P2-A crm_scope / tasks_read politikalarının ALT kümesidir.
  select m.role::text into v_role from public.organization_members m
   where m.user_id = r.user_id and m.organization_id = r.organization_id and m.status = 'active';
  select coalesce(cs.agent_scope, 'own') into v_scope from public.crm_settings cs where cs.organization_id = r.organization_id;
  v_scope := coalesce(v_scope, 'own');

  v_today := r.local_date;
  v_start := (v_today::timestamp at time zone 'Europe/Istanbul');
  v_end := ((v_today + 1)::timestamp at time zone 'Europe/Istanbul');
  v_leads := exists (select 1 from public.role_permissions rp where rp.role::text = v_role and rp.permission = 'leads.read');
  v_appts := exists (select 1 from public.role_permissions rp where rp.role::text = v_role and rp.permission = 'appointments.read')
             and exists (select 1 from public.org_feature_set_core(r.organization_id) f where f.feature_key = 'crm.appointments');
  v_tasks := v_leads and exists (select 1 from public.org_feature_set_core(r.organization_id) f where f.feature_key = 'crm.tasks');
  v_all := v_role in ('owner', 'admin') or v_scope = 'all';
  v_pool := v_scope = 'own_pool';

  select jsonb_build_object(
    'org', (select coalesce(s.display_name, o.name) from public.organizations o
              left join public.organization_settings s on s.organization_id = o.id where o.id = r.organization_id),
    'tasks_enabled', v_tasks,
    'overdue_tasks', case when v_tasks then (
        select count(*) from public.tasks t
         where t.organization_id = r.organization_id and t.assigned_to = r.user_id and t.status = 'open' and t.due_at is not null
           and ((t.all_day and t.due_at < v_start) or (not t.all_day and t.due_at < now()))
           and public.digest_task_visible(t.organization_id, t.customer_id, r.user_id, v_all, v_pool)) else 0 end,
    'today_tasks', case when v_tasks then (
        select count(*) from public.tasks t
         where t.organization_id = r.organization_id and t.assigned_to = r.user_id and t.status = 'open'
           and t.due_at >= v_start and t.due_at < v_end
           and public.digest_task_visible(t.organization_id, t.customer_id, r.user_id, v_all, v_pool)) else 0 end,
    'priority_tasks', case when v_tasks then (
        select count(*) from public.tasks t
         where t.organization_id = r.organization_id and t.assigned_to = r.user_id and t.status = 'open' and t.priority = 'high'
           and public.digest_task_visible(t.organization_id, t.customer_id, r.user_id, v_all, v_pool)) else 0 end,
    'today_appointments', case when v_appts then (
        select count(*) from public.appointments a
         where a.organization_id = r.organization_id and a.assigned_to = r.user_id
           and a.status in ('requested', 'confirmed') and a.scheduled_at >= v_start and a.scheduled_at < v_end) else 0 end,
    'new_leads', case when v_leads then (
        select count(*) from public.leads l
         where l.organization_id = r.organization_id and l.deleted_at is null and l.status = 'new'
           and (v_all or l.assigned_to = r.user_id or (l.assigned_to is null and v_pool))) else 0 end,
    'follow_ups', case when v_leads then (
        select count(*) from public.leads l
         where l.organization_id = r.organization_id and l.deleted_at is null
           and l.status not in ('closed', 'cancelled') and l.next_follow_up_at < v_end
           and (v_all or l.assigned_to = r.user_id)) else 0 end
  ) into v;
  return v;
end;
$$;
revoke all on function public.digest_compose(bigint) from public, anon, authenticated;
grant execute on function public.digest_compose(bigint) to service_role;

notify pgrst, 'reload schema';
