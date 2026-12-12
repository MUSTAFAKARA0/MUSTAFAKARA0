-- P2-C1 03 · PARÇA 2/5 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin if to_regclass('public.notifications') is null and not exists (select 1 from pg_proc where proname = 'notifications' and pronamespace = 'public'::regnamespace) then raise exception 'DUR: önce PARÇA 1 çalıştırılmalı'; end if; end $sira$;

-- -----------------------------------------------------------------------------
-- (3) Yapı kuralları
-- -----------------------------------------------------------------------------
create or replace function public.tasks_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cust uuid;
  v_org uuid;
begin
  if tg_op = 'UPDATE' then
    if new.organization_id <> old.organization_id then
      raise exception 'organization_immutable' using errcode = '42501';
    end if;
    -- Müşteri yalnız birleştirmede (tetikleyici) değişir; aksi hâlde müşteri bağlantısı RPC'de ayrıca denetlenir
    new.version := old.version + 1;
    new.updated_at := now();
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    new.request_id := old.request_id;
    if new.status is distinct from old.status then
      new.status_changed_at := now();
    else
      new.status_changed_at := old.status_changed_at;
    end if;
  else
    new.version := 1;
    new.status_changed_at := now();
    new.created_at := now();
    new.updated_at := now();
  end if;

  new.title := btrim(new.title);
  if new.notes is not null and btrim(new.notes) = '' then
    new.notes := null;
  end if;

  -- Durum ile tamamlama alanları tutarlı
  if new.status = 'done' then
    if tg_op = 'INSERT' or old.status <> 'done' then
      new.completed_at := now();
      new.completed_by := (select auth.uid());
    end if;
  else
    new.completed_at := null;
    new.completed_by := null;
  end if;

  -- Tarih aralığı (yazım hatası yakalanır; geçmiş tarih serbest: gecikmiş iş kaydı)
  if new.due_at is not null and (new.due_at < timestamptz '2000-01-01' or new.due_at > now() + interval '5 years') then
    raise exception 'invalid_task' using errcode = '22023', hint = 'Son tarih geçersiz.';
  end if;
  if new.remind_at is not null and (new.remind_at < timestamptz '2000-01-01' or new.remind_at > now() + interval '5 years') then
    raise exception 'invalid_task' using errcode = '22023', hint = 'Hatırlatma zamanı geçersiz.';
  end if;
  -- Tüm gün: son tarih yerel gün başına sabitlenir (gün karşılaştırması saatten bağımsız)
  if new.all_day and new.due_at is not null then
    new.due_at := (public.crm_local_date(new.due_at)::timestamp) at time zone 'Europe/Istanbul';
  end if;

  -- Bağlantılar: aynı ofis; talep seçildiyse müşteri talebin müşterisi
  if new.lead_id is not null and (tg_op = 'INSERT' or new.lead_id is distinct from old.lead_id or new.customer_id is distinct from old.customer_id) then
    select l.customer_id, l.organization_id into v_cust, v_org from public.leads l where l.id = new.lead_id;
    if v_org is distinct from new.organization_id then
      raise exception 'cross_tenant_reference' using errcode = '42501', hint = 'Talep bu ofise ait değil.';
    end if;
    if new.customer_id is null then
      new.customer_id := v_cust;
    elsif v_cust is distinct from new.customer_id then
      raise exception 'cross_tenant_reference' using errcode = '42501', hint = 'Talep bu müşteriye ait değil.';
    end if;
  end if;
  if new.customer_id is not null and (tg_op = 'INSERT' or new.customer_id is distinct from old.customer_id) then
    if not exists (select 1 from public.customers c where c.id = new.customer_id and c.organization_id = new.organization_id) then
      raise exception 'cross_tenant_reference' using errcode = '42501', hint = 'Müşteri bu ofise ait değil.';
    end if;
  end if;
  if new.property_id is not null and (tg_op = 'INSERT' or new.property_id is distinct from old.property_id) then
    if not exists (select 1 from public.properties p where p.id = new.property_id and p.organization_id = new.organization_id) then
      raise exception 'cross_tenant_reference' using errcode = '42501', hint = 'İlan bu ofise ait değil.';
    end if;
  end if;
  if new.appointment_id is not null and (tg_op = 'INSERT' or new.appointment_id is distinct from old.appointment_id or new.customer_id is distinct from old.customer_id) then
    select a.customer_id, a.organization_id into v_cust, v_org from public.appointments a where a.id = new.appointment_id;
    if v_org is distinct from new.organization_id then
      raise exception 'cross_tenant_reference' using errcode = '42501', hint = 'Randevu bu ofise ait değil.';
    end if;
    if new.customer_id is null then
      new.customer_id := v_cust;
    elsif v_cust is distinct from new.customer_id then
      raise exception 'cross_tenant_reference' using errcode = '42501', hint = 'Randevu bu müşteriye ait değil.';
    end if;
  end if;

  -- Sorumlu: ofisin etkin üyesi
  if new.assigned_to is not null and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to)
     and not public.crm_task_assignable(new.organization_id, new.assigned_to) then
    raise exception 'assignee_not_member' using errcode = '42501', hint = 'Görev yalnız ofisin etkin bir üyesine atanabilir.';
  end if;
  return new;
end;
$$;
revoke all on function public.tasks_guard() from public, anon, authenticated;

drop trigger if exists a1_tasks_guard on public.tasks;
create trigger a1_tasks_guard before insert or update on public.tasks
  for each row execute function public.tasks_guard();
-- Abonelik (P1-C) ve paket (P2-0): yeni görev
drop trigger if exists aa0_entitlement_guard on public.tasks;
create trigger aa0_entitlement_guard before insert on public.tasks
  for each row execute function public.entitlement_write_guard();
drop trigger if exists aa1_feature_guard on public.tasks;
create trigger aa1_feature_guard before insert on public.tasks
  for each row execute function public.feature_write_guard('crm.tasks');
-- Kısıtlı ofiste içerik düzenleme kilidi: tamamlama / iptal, devir ve birleştirme açık
drop trigger if exists aa2_entitlement_edit_guard on public.tasks;
create trigger aa2_entitlement_edit_guard before update on public.tasks
  for each row execute function public.entitlement_edit_guard('status', 'status_changed_at', 'completed_at', 'completed_by', 'lead_id', 'property_id', 'appointment_id',
    'assigned_to', 'customer_id', 'version', 'updated_at');

-- Görev geçmişi (yalnız yapısal değerler)
create or replace function public._crm_task_event(p_task public.tasks, p_action text, p_changes jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.task_events (organization_id, task_id, version, action, changes, changed_by)
  values (p_task.organization_id, p_task.id, p_task.version, p_action, coalesce(p_changes, '{}'::jsonb), (select auth.uid()))
  on conflict (task_id, version) do nothing;
$$;
revoke all on function public._crm_task_event(public.tasks, text, jsonb) from public, anon, authenticated;

-- Görev atandı bildirimi + silinen görevin bildirimleri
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
     and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to) then
    insert into public.notifications (organization_id, user_id, kind, entity_id, dedupe_key, actor_id)
    values (new.organization_id, new.assigned_to, 'task_assigned', new.id, 'task_assigned:' || new.id || ':' || new.version, (select auth.uid()))
    on conflict (user_id, dedupe_key) do nothing;
  end if;
  return null;
end;
$$;
revoke all on function public.tasks_after_write() from public, anon, authenticated;

drop trigger if exists tasks_after_write on public.tasks;
create trigger tasks_after_write after insert or update of assigned_to or delete on public.tasks
  for each row execute function public.tasks_after_write();

-- -----------------------------------------------------------------------------
-- (4) Yetkiler ve görünürlük (istemci yalnız okur)
-- -----------------------------------------------------------------------------
alter table public.tasks enable row level security;
alter table public.task_events enable row level security;
alter table public.notifications enable row level security;
revoke all on public.tasks, public.task_events, public.notifications from anon, authenticated;
grant select on public.tasks, public.task_events, public.notifications to authenticated;

drop policy if exists tasks_read on public.tasks;
create policy tasks_read on public.tasks for select to authenticated
  using (
    organization_id in (select public.user_org_ids('leads.read'))
    and organization_id in (select public.crm_task_org_ids(false))
    and (
      organization_id in (select public.crm_all_org_ids())
      or (
        (assigned_to = (select auth.uid())
          or created_by = (select auth.uid())
          or (assigned_to is null and organization_id in (select public.crm_pool_org_ids())))
        -- Müşteriye erişimi kalkan (devir / atama değişikliği) danışman, o müşteriye bağlı görevin metnini de göremez
        and (customer_id is null or public.crm_customer_visible(customer_id))
      )
    )
  );

drop policy if exists task_events_read on public.task_events;
create policy task_events_read on public.task_events for select to authenticated
  using (
    organization_id in (select public.crm_task_org_ids(false))
    and exists (select 1 from public.tasks t where t.id = task_id)
  );

-- Bildirim: yalnız kendi bildirimleri, etkin üyesi olunan kurumda; görev bildirimleri paket kapalıysa görünmez
drop policy if exists notifications_read on public.notifications;
create policy notifications_read on public.notifications for select to authenticated
  using (
    user_id = (select auth.uid())
    and organization_id in (select public.member_org_ids())
    and (kind not like 'task\_%' or organization_id in (select public.crm_task_org_ids(false)))
  );

-- -----------------------------------------------------------------------------
-- (5) Yazım: oluştur / düzenle (tek nokta)
-- -----------------------------------------------------------------------------
-- p_data anahtarları: title, notes, due_at, all_day, remind_at, priority, assigned_to, customer_id, lead_id, property_id,
-- appointment_id. Düzenlemede yalnız gönderilen anahtarlar değişir. Dönüş: {id, version, status: created|updated|duplicate}

commit;
select 'PARÇA 2/5 TAMAM' as durum;
