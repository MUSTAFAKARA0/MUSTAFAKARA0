-- =============================================================================
-- Görevler, Bugün ve bildirimler — 3/5 UYGULAMA: supabase/pending/20261229000001_tasks_today.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Yalnız yeni tablolar, fonksiyonlar ve tetikleyiciler eklenir; mevcut müşteri, talep, randevu ve aşama verisi DEĞİŞMEZ.
-- Telefonda SQL Editor büyük dosyada donarsa aynı gövde 03_parca_1…N.sql dosyalarındadır (sırayla; her parça tek işlem).
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 03_apply.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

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
  if to_regclass('public.search_criteria') is null or to_regclass('public.pipeline_stages') is null or to_regprocedure('public.crm_customer_visible(uuid)') is null then
    raise exception 'DUR: ön koşul eksik — P2-D, P2-B ve P2-A canlıda olmalı';
  end if;
  if to_regprocedure('public.feature_write_guard()') is null or to_regprocedure('public.entitlement_write_guard()') is null then
    raise exception 'DUR: ön koşul eksik — P2-0 ve L canlıda olmalı';
  end if;
  if to_regclass('public.notifications') is not null and to_regclass('public.tasks') is null then
    raise exception 'DUR: notifications adlı başka bir tablo var';
  end if;
  -- PL/pgSQL gövdeleri oluşturulurken doğrulanmaz: çalışma anı bağımlılıkları burada denetlenir
  if not (to_regprocedure('public.has_org_permission(uuid,text)') is not null and to_regprocedure('public.crm_lead_visible(uuid)') is not null
            and to_regprocedure('public.crm_customer_visible(uuid)') is not null and to_regprocedure('public.crm_all_org_ids()') is not null
            and to_regprocedure('public.crm_pool_org_ids()') is not null and to_regprocedure('public.member_org_ids()') is not null
            and to_regprocedure('public.user_org_ids(text)') is not null and to_regprocedure('public.org_feature_set_core(uuid)') is not null
            and to_regprocedure('public.org_entitlement_core(uuid)') is not null and to_regprocedure('public.entitlement_edit_guard()') is not null
            and to_regprocedure('public.crm_transfer_ownership(uuid,uuid,uuid,boolean)') is not null
            and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings'
                   and column_name in ('enforce_subscription_policy', 'enforce_feature_matrix')) = 2) then
    raise exception 'DUR: çalışma anı bağımlılığı eksik (görünürlük / paket kümesi / abonelik / devir fonksiyonları)';
  end if;
end
$koruma$;

-- ---- 20261229000001_tasks_today ---------------------------------------------------
create or replace function public.crm_local_date(p_at timestamptz)
returns date
language sql
stable
set search_path = ''
as $$
  select (p_at at time zone 'Europe/Istanbul')::date;
$$;
grant execute on function public.crm_local_date(timestamptz) to authenticated, service_role;

-- Çağıranın görev modülünü kullanabildiği kurumlar. p_write=false: okunur paket kümesi (süresi biten Profesyonel de okur);
-- p_write=true: yazılabilir küme (etkin abonelik + paket). Sorgu başına bir kez hesaplanır (politikada küme olarak).
create or replace function public.crm_task_org_ids(p_write boolean default false)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
    from public.organization_members m
   where m.user_id = (select auth.uid())
     and m.status = 'active'
     and exists (select 1 from public.org_feature_set_core(m.organization_id) f
                  where f.feature_key = 'crm.tasks' and (not coalesce(p_write, false) or f.writable));
$$;
revoke all on function public.crm_task_org_ids(boolean) from public, anon;
grant execute on function public.crm_task_org_ids(boolean) to authenticated;

-- Atanabilir mi: kurumun etkin üyesi ve müşteri / talep okuyabiliyor (izleyici de dahil olabilir: leads.read)
create or replace function public.crm_task_assignable(p_org uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user is not null and exists (
    select 1 from public.organization_members m
     where m.organization_id = p_org and m.user_id = p_user and m.status = 'active');
$$;
revoke all on function public.crm_task_assignable(uuid, uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- (2) Tablolar
-- -----------------------------------------------------------------------------
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  notes text check (notes is null or char_length(notes) <= 2000),
  due_at timestamptz,
  all_day boolean not null default false,
  remind_at timestamptz,
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  status text not null default 'open' check (status in ('open', 'done', 'cancelled')),
  status_changed_at timestamptz not null default now(),
  assigned_to uuid references auth.users (id) on delete set null,
  customer_id uuid references public.customers (id) on delete cascade,
  lead_id uuid references public.leads (id) on delete set null,
  property_id uuid references public.properties (id) on delete set null,
  appointment_id uuid references public.appointments (id) on delete set null,
  completed_at timestamptz,
  completed_by uuid references auth.users (id) on delete set null,
  request_id uuid,
  version integer not null default 1,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tasks_all_day_needs_due check (not all_day or due_at is not null),
  constraint tasks_done_consistent check ((status = 'done') = (completed_at is not null)),
  constraint tasks_remind_window check (remind_at is null or due_at is null or remind_at <= due_at + interval '2 days')
);
create index if not exists tasks_org_status_due_idx on public.tasks (organization_id, status, due_at);
create index if not exists tasks_assignee_open_idx on public.tasks (assigned_to, due_at) where status = 'open';
create index if not exists tasks_customer_idx on public.tasks (customer_id) where customer_id is not null;
create index if not exists tasks_lead_idx on public.tasks (lead_id) where lead_id is not null;
create index if not exists tasks_property_idx on public.tasks (property_id) where property_id is not null;
create index if not exists tasks_appointment_idx on public.tasks (appointment_id) where appointment_id is not null;
create index if not exists tasks_created_by_idx on public.tasks (created_by);
create unique index if not exists tasks_request_idx on public.tasks (organization_id, created_by, request_id) where request_id is not null;

create table if not exists public.task_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  task_id uuid not null references public.tasks (id) on delete cascade,
  version integer not null,
  action text not null check (action in ('created', 'updated', 'completed', 'reopened', 'cancelled', 'transferred', 'merged', 'anonymized')),
  -- Yalnız değişen alan adları ve yapısal değerler (durum, öncelik, sorumlu, tarih); başlık ve not metni YOK
  changes jsonb not null default '{}'::jsonb check (jsonb_typeof(changes) = 'object'),
  changed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists task_events_task_version_idx on public.task_events (task_id, version);
create index if not exists task_events_changed_by_idx on public.task_events (changed_by);

create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('task_assigned', 'task_due', 'task_overdue', 'task_reminder', 'lead_assigned', 'appointment_assigned')),
  entity_id uuid not null,
  dedupe_key text not null check (char_length(dedupe_key) <= 160),
  actor_id uuid references auth.users (id) on delete set null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists notifications_dedupe_idx on public.notifications (user_id, dedupe_key);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_entity_idx on public.notifications (entity_id);
-- Yabancı anahtar taramaları (kullanıcı / kurum silinirken sıralı tarama olmasın)
create index if not exists tasks_assigned_to_idx on public.tasks (assigned_to) where assigned_to is not null;
create index if not exists tasks_completed_by_idx on public.tasks (completed_by) where completed_by is not null;
create index if not exists task_events_org_idx on public.task_events (organization_id);
create index if not exists notifications_org_idx on public.notifications (organization_id);
create index if not exists notifications_actor_idx on public.notifications (actor_id) where actor_id is not null;

-- Tablolar oluşturulur oluşturulmaz kilitlenir: RLS açık + istemci yazımı yok (politika gelene dek kimse okuyamaz).
-- Telefon için bölünmüş kurulumda 1. parça tek başına bırakılsa bile tablolar açık kalmaz.
alter table public.tasks enable row level security;
alter table public.task_events enable row level security;
alter table public.notifications enable row level security;
revoke all on public.tasks, public.task_events, public.notifications from anon, authenticated;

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
create or replace function public.crm_save_task(p_id uuid, p_version integer, p_request uuid, p_data jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  r public.tasks;
  o public.tasks;
  k text;
  v_org uuid;
  v_all boolean;
  v_changes jsonb := '{}'::jsonb;
  v_existing uuid;
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'invalid_task' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(p_data) loop
    if k not in ('organization_id', 'title', 'notes', 'due_at', 'all_day', 'remind_at', 'priority', 'assigned_to', 'customer_id',
                 'lead_id', 'property_id', 'appointment_id') then
      raise exception 'invalid_task' using errcode = '22023', hint = 'Bilinmeyen alan: ' || k;
    end if;
  end loop;

  if p_id is null then
    begin
      v_org := (p_data ->> 'organization_id')::uuid;
    exception when invalid_text_representation then
      raise exception 'invalid_task' using errcode = '22023';
    end;
    if v_org is null or not public.has_org_permission(v_org, 'leads.create') then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    r.organization_id := v_org;
    r.assigned_to := v_uid;
    r.all_day := false;
    r.priority := 'normal';
    r.status := 'open';
  else
    select * into o from public.tasks t where t.id = p_id for update;
    if o.id is null or not public.has_org_permission(o.organization_id, 'leads.update') then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    v_org := o.organization_id;
    r := o;
  end if;

  v_all := v_org in (select public.crm_all_org_ids());
  -- Görünürlük (okuma politikasıyla aynı): görmediği görevi düzenleyemez
  if p_id is not null and not (v_all or o.assigned_to = v_uid or o.created_by = v_uid
       or (o.assigned_to is null and v_org in (select public.crm_pool_org_ids()))) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  -- Paket (yazılabilir küme) ve abonelik: oluşturma ve içerik düzenleme
  if v_org not in (select public.crm_task_org_ids(true)) then
    raise exception 'plan_feature_missing' using errcode = 'P0001', hint = 'Görev yönetimi paketinizde bulunmuyor.';
  end if;
  if coalesce((select ps.enforce_subscription_policy from public.platform_settings ps where ps.id), false)
     and not coalesce((select e.can_write from public.org_entitlement_core(v_org) e), false) then
    raise exception 'subscription_restricted' using errcode = 'P0001',
      hint = 'Abonelik kısıtlı: yeni görev ve düzenleme kapalı. Açık görevleri tamamlayabilir ya da iptal edebilirsiniz.';
  end if;

  if p_id is null then
    if p_request is not null then
      perform pg_advisory_xact_lock(hashtextextended(v_org::text || ':task:' || p_request::text, 0));
      select t.id into v_existing from public.tasks t
       where t.organization_id = v_org and t.request_id = p_request and t.created_by = v_uid;
      if v_existing is not null then
        select * into r from public.tasks t where t.id = v_existing;
        return jsonb_build_object('id', r.id, 'version', r.version, 'status', 'duplicate');
      end if;
    end if;
  else
    if p_version is null or o.version <> p_version then
      raise exception 'version_conflict' using errcode = 'P0001', hint = 'Görev siz açtıktan sonra değişti. Sayfa yenilendi; tekrar deneyin.';
    end if;
    if o.status <> 'open' then
      raise exception 'invalid_task' using errcode = '22023', hint = 'Kapanmış görev düzenlenemez; önce yeniden açın.';
    end if;
  end if;

  begin
    if p_data ? 'title' then r.title := p_data ->> 'title'; end if;
    if p_data ? 'notes' then r.notes := p_data ->> 'notes'; end if;
    if p_data ? 'due_at' then r.due_at := (p_data ->> 'due_at')::timestamptz; end if;
    if p_data ? 'all_day' then r.all_day := coalesce((p_data ->> 'all_day')::boolean, false); end if;
    if p_data ? 'remind_at' then r.remind_at := (p_data ->> 'remind_at')::timestamptz; end if;
    if p_data ? 'priority' then r.priority := coalesce(p_data ->> 'priority', 'normal'); end if;
    if p_data ? 'assigned_to' then r.assigned_to := (p_data ->> 'assigned_to')::uuid; end if;
    if p_data ? 'customer_id' then r.customer_id := (p_data ->> 'customer_id')::uuid; end if;
    if p_data ? 'lead_id' then r.lead_id := (p_data ->> 'lead_id')::uuid; end if;
    if p_data ? 'property_id' then r.property_id := (p_data ->> 'property_id')::uuid; end if;
    if p_data ? 'appointment_id' then r.appointment_id := (p_data ->> 'appointment_id')::uuid; end if;
  exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format or cannot_coerce then
    raise exception 'invalid_task' using errcode = '22023', hint = 'Geçersiz değer.';
  end;
  if r.title is null or char_length(btrim(r.title)) = 0 then
    raise exception 'invalid_task' using errcode = '22023', hint = 'Görev başlığı yazın.';
  end if;

  -- Atama yetkisi: ofisin tamamını görmeyen kullanıcı yalnız kendine atar (başkasına atanmış görevi de devredemez)
  if not v_all and (r.assigned_to is distinct from v_uid) and (p_id is null or r.assigned_to is distinct from o.assigned_to) then
    raise exception 'forbidden_assignment' using errcode = '42501', hint = 'Görevi yalnız kendinize atayabilirsiniz.';
  end if;
  if r.assigned_to is null and not v_all then
    raise exception 'forbidden_assignment' using errcode = '42501', hint = 'Görevi yalnız kendinize atayabilirsiniz.';
  end if;

  -- Bağlantılar çağırana görünür olmalı; silinmiş / anonimleştirilmiş müşteriye yeni bağ kurulmaz
  if r.customer_id is not null and (p_id is null or r.customer_id is distinct from o.customer_id) then
    -- Paylaşımlı kilit: denetim ile kayıt arasında birleştirme / anonimleştirme araya giremez
    perform 1 from public.customers c where c.id = r.customer_id for share;
    if not public.crm_customer_visible(r.customer_id)
       or exists (select 1 from public.customers c where c.id = r.customer_id and (c.deleted_at is not null or c.anonymized_at is not null or c.merged_into is not null)) then
      raise exception 'not_found' using errcode = 'P0002', hint = 'Müşteri bulunamadı.';
    end if;
  end if;
  if r.lead_id is not null and (p_id is null or r.lead_id is distinct from o.lead_id) then
    perform 1 from public.leads l where l.id = r.lead_id for share;
    if not public.crm_lead_visible(r.lead_id) or exists (select 1 from public.leads l where l.id = r.lead_id and l.deleted_at is not null) then
      raise exception 'not_found' using errcode = 'P0002', hint = 'Talep bulunamadı.';
    end if;
  end if;
  if r.appointment_id is not null and (p_id is null or r.appointment_id is distinct from o.appointment_id) then
    if not exists (select 1 from public.appointments a where a.id = r.appointment_id and a.organization_id = v_org
                     and (v_all or a.assigned_to = v_uid or public.crm_customer_visible(a.customer_id))) then
      raise exception 'not_found' using errcode = 'P0002', hint = 'Randevu bulunamadı.';
    end if;
  end if;
  if r.property_id is not null and (p_id is null or r.property_id is distinct from o.property_id) then
    if not exists (select 1 from public.properties p where p.id = r.property_id and p.organization_id = v_org and p.deleted_at is null) then
      raise exception 'not_found' using errcode = 'P0002', hint = 'İlan bulunamadı.';
    end if;
  end if;

  begin
    if p_id is null then
      r.id := gen_random_uuid();
      r.request_id := p_request;
      r.created_by := v_uid;
      insert into public.tasks select r.*;
      select * into r from public.tasks t where t.id = r.id;
      perform public._crm_task_event(r, 'created',
        jsonb_build_object('status', r.status, 'priority', r.priority, 'assigned_to', r.assigned_to, 'due_at', r.due_at, 'all_day', r.all_day));
      return jsonb_build_object('id', r.id, 'version', r.version, 'status', 'created');
    end if;

    update public.tasks t set
      title = r.title, notes = r.notes, due_at = r.due_at, all_day = r.all_day, remind_at = r.remind_at, priority = r.priority,
      assigned_to = r.assigned_to, customer_id = r.customer_id, lead_id = r.lead_id, property_id = r.property_id,
      appointment_id = r.appointment_id
     where t.id = r.id;
    select * into r from public.tasks t where t.id = p_id;
  exception
    when check_violation then
      raise exception 'invalid_task' using errcode = '22023', hint = 'Görev bilgileri geçersiz (başlık, tarih ya da hatırlatma).';
    when not_null_violation then
      raise exception 'invalid_task' using errcode = '22023', hint = 'Görev başlığı yazın.';
  end;

  -- Geçmiş: yalnız değişen alanlar; metin alanlarında yalnız "değişti" işareti
  if r.title is distinct from o.title then v_changes := v_changes || jsonb_build_object('title', true); end if;
  if r.notes is distinct from o.notes then v_changes := v_changes || jsonb_build_object('notes', true); end if;
  if r.due_at is distinct from o.due_at or r.all_day is distinct from o.all_day then
    v_changes := v_changes || jsonb_build_object('due_at', jsonb_build_array(o.due_at, r.due_at), 'all_day', r.all_day);
  end if;
  if r.remind_at is distinct from o.remind_at then v_changes := v_changes || jsonb_build_object('remind_at', jsonb_build_array(o.remind_at, r.remind_at)); end if;
  if r.priority is distinct from o.priority then v_changes := v_changes || jsonb_build_object('priority', jsonb_build_array(o.priority, r.priority)); end if;
  if r.assigned_to is distinct from o.assigned_to then v_changes := v_changes || jsonb_build_object('assigned_to', jsonb_build_array(o.assigned_to, r.assigned_to)); end if;
  if r.customer_id is distinct from o.customer_id then v_changes := v_changes || jsonb_build_object('customer_id', jsonb_build_array(o.customer_id, r.customer_id)); end if;
  if r.lead_id is distinct from o.lead_id then v_changes := v_changes || jsonb_build_object('lead_id', jsonb_build_array(o.lead_id, r.lead_id)); end if;
  if r.property_id is distinct from o.property_id then v_changes := v_changes || jsonb_build_object('property_id', jsonb_build_array(o.property_id, r.property_id)); end if;
  if r.appointment_id is distinct from o.appointment_id then v_changes := v_changes || jsonb_build_object('appointment_id', jsonb_build_array(o.appointment_id, r.appointment_id)); end if;
  perform public._crm_task_event(r, 'updated', v_changes);
  return jsonb_build_object('id', r.id, 'version', r.version, 'status', 'updated');
end;
$$;
revoke all on function public.crm_save_task(uuid, integer, uuid, jsonb) from public, anon;
grant execute on function public.crm_save_task(uuid, integer, uuid, jsonb) to authenticated;

-- Durum: tamamla / iptal (kısıtlıda da açık) · yeniden aç (yazılabilir paket + abonelik)
create or replace function public.crm_set_task_status(p_id uuid, p_version integer, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  r public.tasks;
  v_from text;
begin
  if v_uid is null or p_status is null or p_status not in ('open', 'done', 'cancelled') then
    raise exception 'invalid_task' using errcode = '22023';
  end if;
  select * into r from public.tasks t where t.id = p_id for update;
  if r.id is null or not public.has_org_permission(r.organization_id, 'leads.update')
     or r.organization_id not in (select public.crm_task_org_ids(false))
     or not (r.organization_id in (select public.crm_all_org_ids()) or r.assigned_to = v_uid or r.created_by = v_uid
             or (r.assigned_to is null and r.organization_id in (select public.crm_pool_org_ids()))) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_version is null or r.version <> p_version then
    raise exception 'version_conflict' using errcode = 'P0001', hint = 'Görev siz açtıktan sonra değişti. Sayfa yenilendi; tekrar deneyin.';
  end if;
  if r.status = p_status then
    return jsonb_build_object('id', r.id, 'version', r.version, 'status', 'unchanged');
  end if;
  -- Yeniden açma yeni iştir: yazılabilir paket ve abonelik gerekir; anonimleştirilmiş müşterinin görevi açılamaz
  if p_status = 'open' then
    if r.organization_id not in (select public.crm_task_org_ids(true)) then
      raise exception 'plan_feature_missing' using errcode = 'P0001', hint = 'Görev yönetimi paketinizde bulunmuyor.';
    end if;
    if coalesce((select ps.enforce_subscription_policy from public.platform_settings ps where ps.id), false)
       and not coalesce((select e.can_write from public.org_entitlement_core(r.organization_id) e), false) then
      raise exception 'subscription_restricted' using errcode = 'P0001', hint = 'Abonelik kısıtlı: görev yeniden açılamaz.';
    end if;
    if r.customer_id is not null and exists (select 1 from public.customers c where c.id = r.customer_id and (c.deleted_at is not null or c.anonymized_at is not null)) then
      raise exception 'invalid_task' using errcode = '22023', hint = 'Silinmiş ya da anonimleştirilmiş müşterinin görevi yeniden açılamaz.';
    end if;
  end if;
  v_from := r.status;
  update public.tasks t set status = p_status where t.id = r.id;
  select * into r from public.tasks t where t.id = p_id;
  perform public._crm_task_event(r, case p_status when 'done' then 'completed' when 'cancelled' then 'cancelled' else 'reopened' end,
    jsonb_build_object('status', jsonb_build_array(v_from, p_status)));
  return jsonb_build_object('id', r.id, 'version', r.version, 'status', 'updated', 'task_status', r.status);
end;
$$;
revoke all on function public.crm_set_task_status(uuid, integer, text) from public, anon;
grant execute on function public.crm_set_task_status(uuid, integer, text) to authenticated;

-- -----------------------------------------------------------------------------
-- (6) Bildirimler
-- -----------------------------------------------------------------------------
-- Okundu işareti: yalnız kendi bildirimleri (p_ids null → hepsi)
create or replace function public.crm_mark_notifications_read(p_ids bigint[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  if (select auth.uid()) is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.notifications n set read_at = now()
   where n.user_id = (select auth.uid()) and n.read_at is null
     and (p_ids is null or n.id = any (p_ids));
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.crm_mark_notifications_read(bigint[]) from public, anon;
grant execute on function public.crm_mark_notifications_read(bigint[]) to authenticated;

-- Panel açılınca / zil yenilenince: çağırana atanmış açık görevler için hatırlatma, bugün ve gecikme bildirimleri (tekil);
-- eski bildirimler temizlenir (okunmuş 30 gün, tümü 90 gün). Dönüş: okunmamış sayı. Dışarıya e-posta / SMS GÖNDERİLMEZ.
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
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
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
     -- Var olan bildirim sınırdan önce elenir: eski gecikmeler yeni hatırlatmaları açlıkta bırakmaz
     and not exists (select 1 from public.notifications n where n.user_id = v_uid and n.dedupe_key = x.kind || ':' || t.id || ':' || x.stamp)
   order by t.due_at desc nulls last
   limit 200
  on conflict (user_id, dedupe_key) do nothing;

  delete from public.notifications n
   where n.user_id = v_uid
     and ((n.read_at is not null and n.read_at < now() - interval '30 days') or n.created_at < now() - interval '90 days');

  select count(*) into v_n from public.notifications n
   where n.user_id = v_uid and n.read_at is null
     and n.organization_id in (select public.member_org_ids())
     and (n.kind not like 'task\_%' or n.organization_id in (select public.crm_task_org_ids(false)));
  return v_n;
end;
$$;
revoke all on function public.crm_sync_my_notifications() from public, anon;
grant execute on function public.crm_sync_my_notifications() to authenticated;

-- Talep / randevu bana atandığında (atayan ben değilsem) bildirim; ziyaretçi formu (oturumsuz) atama yapmaz
create or replace function public.crm_notify_assignee()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.assigned_to is null or new.assigned_to is not distinct from (select auth.uid()) then
    return null;
  end if;
  if tg_op = 'UPDATE' and new.assigned_to is not distinct from old.assigned_to then
    return null;
  end if;
  -- Toplu devirde (aynı işlemde) alıcı başına en çok 20 bildirim: zil taşmaz, devir yavaşlamaz
  if (select count(*) from public.notifications n where n.user_id = new.assigned_to and n.created_at = now()) >= 20 then
    return null;
  end if;
  if tg_table_name = 'leads' then
    if new.deleted_at is not null then
      return null;
    end if;
    insert into public.notifications (organization_id, user_id, kind, entity_id, dedupe_key, actor_id)
    values (new.organization_id, new.assigned_to, 'lead_assigned', new.id,
            'lead_assigned:' || new.id || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDDHH24'), (select auth.uid()))
    on conflict (user_id, dedupe_key) do nothing;
  else
    if new.status not in ('requested', 'confirmed') then
      return null;
    end if;
    insert into public.notifications (organization_id, user_id, kind, entity_id, dedupe_key, actor_id)
    values (new.organization_id, new.assigned_to, 'appointment_assigned', new.id,
            'appointment_assigned:' || new.id || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDDHH24'), (select auth.uid()))
    on conflict (user_id, dedupe_key) do nothing;
  end if;
  return null;
end;
$$;
revoke all on function public.crm_notify_assignee() from public, anon, authenticated;

-- Yoğun tablo: tetikleyici yoksa oluşturulur (drop trigger tabloyu okumaya da kilitler; yeniden çalıştırmada kilit alınmaz)
do $g$
begin
  if not exists (select 1 from pg_trigger where tgname = 'zz_notify_assignee' and tgrelid = 'public.leads'::regclass) then
    create trigger zz_notify_assignee after insert or update of assigned_to on public.leads
  for each row execute function public.crm_notify_assignee();
  end if;
end;
$g$;
-- Yoğun tablo: tetikleyici yoksa oluşturulur (drop trigger tabloyu okumaya da kilitler; yeniden çalıştırmada kilit alınmaz)
do $g$
begin
  if not exists (select 1 from pg_trigger where tgname = 'zz_notify_assignee' and tgrelid = 'public.appointments'::regclass) then
    create trigger zz_notify_assignee after insert or update of assigned_to on public.appointments
  for each row execute function public.crm_notify_assignee();
  end if;
end;
$g$;

-- -----------------------------------------------------------------------------
-- (7) Devir, birleştirme ve anonimleştirme ile uyum (P2-A fonksiyonları değişmez)
-- -----------------------------------------------------------------------------
-- Devir: P2-A crm_transfer_ownership aynı işlemde 'crm.transferred' denetim kaydı yazar; açık görevler de hedefe geçer
create or replace function public.audit_logs_task_transfer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from uuid;
  v_to uuid;
  r public.tasks;
begin
  begin
    v_from := new.target_id::uuid;
    v_to := nullif(new.metadata ->> 'to', '')::uuid;
  exception when invalid_text_representation then
    return null;
  end;
  if new.organization_id is null or new.actor_id is null or v_from is null or v_from = v_to then
    return null;
  end if;
  -- Hedef etkin üye olmalı (boş: havuza); aksi halde görevler yerinde kalır
  if v_to is not null and not public.crm_task_assignable(new.organization_id, v_to) then
    return null;
  end if;
  for r in
    update public.tasks t set assigned_to = v_to
     where t.organization_id = new.organization_id and t.assigned_to = v_from and t.status = 'open'
    returning t.*
  loop
    perform public._crm_task_event(r, 'transferred', jsonb_build_object('assigned_to', jsonb_build_array(v_from, v_to)));
  end loop;
  return null;
end;
$$;
revoke all on function public.audit_logs_task_transfer() from public, anon, authenticated;

-- Yoğun tablo: tetikleyici yoksa oluşturulur (drop trigger tabloyu okumaya da kilitler; yeniden çalıştırmada kilit alınmaz)
do $g$
begin
  if not exists (select 1 from pg_trigger where tgname = 'audit_logs_task_transfer' and tgrelid = 'public.audit_logs'::regclass) then
    create trigger audit_logs_task_transfer after insert on public.audit_logs
  for each row when (new.action = 'crm.transferred' and new.target_type = 'organization_member')
  execute function public.audit_logs_task_transfer();
  end if;
end;
$g$;

-- Birleştirme: görevler tutulan kayda taşınır. Anonimleştirme: başlık ve not silinir (kişiyi tanıtabilir), açık görev iptal edilir.
create or replace function public.customers_tasks_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.tasks;
begin
  if new.merged_into is not null and old.merged_into is null then
    for r in
      update public.tasks t set customer_id = new.merged_into where t.customer_id = new.id returning t.*
    loop
      perform public._crm_task_event(r, 'merged', jsonb_build_object('customer_id', jsonb_build_array(new.id, new.merged_into)));
    end loop;
  elsif new.anonymized_at is not null and old.anonymized_at is null then
    for r in
      update public.tasks t set title = 'Anonimleştirilmiş görev', notes = null,
             status = case when t.status = 'open' then 'cancelled' else t.status end
       where t.customer_id = new.id
      returning t.*
    loop
      perform public._crm_task_event(r, 'anonymized', '{}'::jsonb);
    end loop;
  elsif new.deleted_at is not null and old.deleted_at is null then
    -- Silinen müşteri: açık görevler iptal edilir (bildirim üretilmez); kalıcı silmede görevler de silinir
    for r in
      update public.tasks t set status = 'cancelled' where t.customer_id = new.id and t.status = 'open' returning t.*
    loop
      perform public._crm_task_event(r, 'cancelled', '{}'::jsonb);
    end loop;
  end if;
  return null;
end;
$$;
revoke all on function public.customers_tasks_follow() from public, anon, authenticated;

-- Yoğun tablo: tetikleyici yoksa oluşturulur (drop trigger tabloyu okumaya da kilitler; yeniden çalıştırmada kilit alınmaz)
do $g$
begin
  if not exists (select 1 from pg_trigger where tgname = 'customers_tasks_follow' and tgrelid = 'public.customers'::regclass) then
    create trigger customers_tasks_follow after update of merged_into, anonymized_at, deleted_at on public.customers
  for each row execute function public.customers_tasks_follow();
  end if;
end;
$g$;

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('tasks', 'task_events', 'notifications') and c.relrowsecurity) <> 3
     or not (exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'a1_tasks_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'tasks') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'aa0_entitlement_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'tasks') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'aa1_feature_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'tasks') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'aa2_entitlement_edit_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'tasks') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'tasks_after_write' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'tasks') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'zz_notify_assignee' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'leads') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'zz_notify_assignee' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'appointments') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'customers_tasks_follow' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'customers') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'audit_logs_task_transfer' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'audit_logs'))
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_save_task(uuid,integer,uuid,jsonb)')) is distinct from 'e7f9667cb3fa280c52be5b568f3aef7d'
     or not (not has_table_privilege('authenticated', 'public.tasks', 'insert') and not has_table_privilege('authenticated', 'public.tasks', 'update')
                and not has_table_privilege('authenticated', 'public.tasks', 'delete') and not has_table_privilege('authenticated', 'public.task_events', 'insert')
                and not has_table_privilege('authenticated', 'public.notifications', 'insert') and not has_table_privilege('authenticated', 'public.notifications', 'update')
                and not has_table_privilege('anon', 'public.tasks', 'select') and not has_function_privilege('anon', 'public.crm_save_task(uuid,integer,uuid,jsonb)', 'execute')
                and has_function_privilege('authenticated', 'public.crm_save_task(uuid,integer,uuid,jsonb)', 'execute')) then
    raise exception 'KONTROL: tablolar, tetikleyiciler, fonksiyon gövdesi ya da yetkiler beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

-- Sonuç (Supabase SQL Editor ön analizi yeni tabloyu reddettiği için çalışma anında okunur)
select coalesce((select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.tasks', false, false, '') columns n text path 'n') x limit 1), 0) as gorev_sayisi,
       (select count(*) from public.customers) as musteri_sayisi;
