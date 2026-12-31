-- =============================================================================
-- Tekrarlayan görev (supabase/pending/20270625000001_task_repeat.sql, TR) — 3/5 UYGULAMA (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Görevlere dört boş sütun, iki yardımcı fonksiyon eklenir; iki görev fonksiyonu değişir. Var olan görevler ve politikalar DEĞİŞMEZ.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 03_apply.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

create temp table tr_once on commit drop as
  select (select string_agg(concat_ws(' · ', p.oid::regprocedure::text, 'sahip ' || pg_get_userbyid(p.proowner), case when p.prosecdef then 'definer' else 'invoker' end, p.provolatile::text, coalesce(array_to_string(p.proconfig, ','), 'ayar yok'), coalesce((select string_agg(x.a, ',' order by x.a) from (select unnest(p.proacl)::text as a) x), 'varsayılan yetki')), ' | ' order by p.proname) from pg_proc p where p.oid in (to_regprocedure('public.crm_save_task(uuid,integer,uuid,jsonb)'), to_regprocedure('public.crm_set_task_status(uuid,integer,text)'))) as ozellik, (select concat_ws(' / ', (select count(*) from public.tasks), (select count(*) from public.tasks where status = 'open'), (select count(*) from public.task_events))) as sayilar;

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
  if not (to_regclass('public.tasks') is not null and to_regprocedure('public.crm_task_assignable(uuid,uuid)') is not null and to_regprocedure('public.crm_task_org_ids(boolean)') is not null and to_regprocedure('public.crm_local_date(timestamptz)') is not null and to_regprocedure('public.org_entitlement_core(uuid)') is not null and to_regprocedure('public._crm_task_event(public.tasks,text,jsonb)') is not null) then
    raise exception 'DUR: önce tasks_today ve task_scope uygulanmalı (01''in 3. satırı)';
  end if;
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_save_task(uuid,integer,uuid,jsonb)')), 'yok') not in ('514d2494274d0ec423f2c8bf0f6cfb9a', 'ad5773a19c86f305c3c546d93554927c') or coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_set_task_status(uuid,integer,text)')), 'yok') not in ('e186ee3b948c9ddc476ca4847454dfc5', '0d336d615404f07b9b2bb69bf26a6bf1') then
    raise exception 'DUR: fonksiyon gövdesi incelenen sürüm değil (01''in 4. ve 5. satırı)';
  end if;
  if (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.crm_save_task(uuid,integer,uuid,jsonb)'), to_regprocedure('public.crm_set_task_status(uuid,integer,text)')) and p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')) <> 2 then
    raise exception 'DUR: fonksiyonların kipi, arama yolu ya da yetkisi beklenen değil (01''in 6. satırı)';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'tasks' and column_name in ('repeat_rule', 'repeat_until', 'repeat_day', 'repeat_next')) not in (0, 4) then
    raise exception 'DUR: tekrar sütunları yarım (01''in 7. satırı)';
  end if;
end
$koruma$;

-- ---- 20270625000001_task_repeat ------------------------------------------------
alter table public.tasks
  add column if not exists repeat_rule text constraint tasks_repeat_rule_check check (repeat_rule in ('daily', 'weekly', 'monthly')),
  add column if not exists repeat_until date,
  add column if not exists repeat_day smallint constraint tasks_repeat_day_check check (repeat_day between 1 and 31),
  add column if not exists repeat_next uuid;
alter table public.tasks drop constraint if exists tasks_repeat_consistent;
alter table public.tasks add constraint tasks_repeat_consistent check (
  case when repeat_rule is null then repeat_until is null and repeat_day is null
       else due_at is not null and (repeat_rule = 'monthly') = (repeat_day is not null) end);
comment on column public.tasks.repeat_rule is 'Tekrar: daily, weekly, monthly; boşsa tek seferlik. Görev tamamlanınca sıradaki tek görev açılır (crm_set_task_status)';
comment on column public.tasks.repeat_until is 'Tekrarın son günü (İstanbul, dahil). Boşsa süresiz';
comment on column public.tasks.repeat_day is 'Aylık tekrarda ayın günü; kısa ayda ayın son gününe çekilir, sonraki ay yine bu gün';
comment on column public.tasks.repeat_next is 'Bu görev tamamlanınca açılan görevin kimliği. Yabancı anahtar değildir: silinen görev bu satırı değiştirmez';

-- Sıradaki son tarih: eski son tarihten sonraki ve geçmişte kalmayan ilk tekrar (İstanbul günü; saat korunur). Atlanan günler için
-- görev açılmaz. İki aday yeter: ilki bugüne eşit ya da önceki gündür, ikincisi her zaman ileridedir.
create or replace function public.crm_task_next_due(p_due timestamptz, p_all_day boolean, p_rule text, p_day smallint, p_now timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  with d as (
    select (p_due at time zone 'Europe/Istanbul') as due, public.crm_local_date(p_now) as today,
           case p_rule when 'daily' then 1 when 'weekly' then 7 end as step
  ), k as (
    select d.due, d.today, d.step, greatest(1, case
             when p_rule = 'monthly' then (extract(year from d.today) * 12 + extract(month from d.today)) - (extract(year from d.due) * 12 + extract(month from d.due))
             else (d.today - d.due::date) / d.step end)::integer as n
      from d
  ), aday as (
    select case when p_rule = 'monthly' then
             (select make_date(extract(year from m.ilk)::integer, extract(month from m.ilk)::integer,
                       least(coalesce(p_day, extract(day from k.due))::integer, extract(day from m.ilk + interval '1 month' - interval '1 day')::integer))
                from (select date_trunc('month', k.due) + make_interval(months => k.n + e.i) as ilk) m)
             else k.due::date + k.step * (k.n + e.i) end as gun, k.due::time as saat, k.today
      from k cross join generate_series(0, 1) as e(i)
  )
  select min((a.gun + a.saat) at time zone 'Europe/Istanbul')
    from aday a
   where p_rule in ('daily', 'weekly', 'monthly')
     and case when p_all_day then a.gun >= a.today else (a.gun + a.saat) at time zone 'Europe/Istanbul' > p_now end;
$$;
revoke all on function public.crm_task_next_due(timestamptz, boolean, text, smallint, timestamptz) from public, anon, authenticated;
grant execute on function public.crm_task_next_due(timestamptz, boolean, text, smallint, timestamptz) to service_role;

-- Sıradaki görevi açar. Yalnız crm_set_task_status çağırır (yetki, görünürlük ve satır kilidi orada). Dönüş: state = opened (id, due_at,
-- all_day) | ended (bitiş geçti) | restricted (paket ya da abonelik yeni göreve kapalı) | customer (müşteri silinmiş)
create or replace function public._crm_task_repeat(p_task public.tasks)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  n public.tasks;
  v_due timestamptz;
begin
  if p_task.organization_id not in (select public.crm_task_org_ids(true))
     or (coalesce((select ps.enforce_subscription_policy from public.platform_settings ps where ps.id), false)
         and not coalesce((select e.can_write from public.org_entitlement_core(p_task.organization_id) e), false)) then
    return jsonb_build_object('state', 'restricted');
  end if;
  v_due := public.crm_task_next_due(p_task.due_at, p_task.all_day, p_task.repeat_rule, p_task.repeat_day, now());
  -- tasks_guard son tarihi ve hatırlatmayı 5 yılla sınırlar; hatırlatma son tarihten en çok 2 gün sonradır
  if v_due is null or public.crm_local_date(v_due) > p_task.repeat_until or v_due > now() + interval '5 years' - interval '3 days' then
    return jsonb_build_object('state', 'ended');
  end if;
  if p_task.customer_id is not null then
    perform 1 from public.customers c where c.id = p_task.customer_id for share;
    if exists (select 1 from public.customers c where c.id = p_task.customer_id
                 and (c.deleted_at is not null or c.anonymized_at is not null or c.merged_into is not null)) then
      return jsonb_build_object('state', 'customer');
    end if;
  end if;

  insert into public.tasks (organization_id, title, notes, due_at, all_day, remind_at, priority, assigned_to, customer_id, lead_id, property_id,
                            created_by, repeat_rule, repeat_until, repeat_day)
  values (p_task.organization_id, p_task.title, p_task.notes, v_due, p_task.all_day, p_task.remind_at + (v_due - p_task.due_at), p_task.priority,
          -- Sorumlu artık etkin üye değilse görev atanmamış açılır (sahip ve yönetici görür)
          case when public.crm_task_assignable(p_task.organization_id, p_task.assigned_to) then p_task.assigned_to end,
          p_task.customer_id,
          -- Silinmiş talep ve ilanın bağı taşınmaz; randevu tek seferliktir, hiç taşınmaz
          (select l.id from public.leads l where l.id = p_task.lead_id and l.organization_id = p_task.organization_id and l.deleted_at is null
              and l.customer_id is not distinct from p_task.customer_id),
          (select p.id from public.properties p where p.id = p_task.property_id and p.organization_id = p_task.organization_id and p.deleted_at is null),
          p_task.created_by, p_task.repeat_rule, p_task.repeat_until, p_task.repeat_day)
  returning * into n;
  perform public._crm_task_event(n, 'created',
    jsonb_build_object('repeated', true, 'status', n.status, 'priority', n.priority, 'assigned_to', n.assigned_to, 'due_at', n.due_at, 'all_day', n.all_day,
      'repeat_rule', n.repeat_rule));
  return jsonb_build_object('state', 'opened', 'id', n.id, 'due_at', n.due_at, 'all_day', n.all_day);
end;
$$;
revoke all on function public._crm_task_repeat(public.tasks) from public, anon, authenticated;
grant execute on function public._crm_task_repeat(public.tasks) to service_role;

-- 20270308000001_task_scope.sql tanımına yalnız tekrar alanları eklendi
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
  v_mgr boolean;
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
                 'lead_id', 'property_id', 'appointment_id', 'repeat_rule', 'repeat_until') then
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
  v_mgr := v_org in (select public.crm_manager_org_ids());
  -- Görünürlük: okuma politikasıyla AYNI yardımcı (crm_task_visible). Görmediği görevi düzenleyemez; müşteriye erişimi
  -- kalkan eski sorumlu / oluşturan, o müşteriye bağlı görevi değiştiremez ve müşteri bağını koparamaz
  if p_id is not null and not public.crm_task_visible(o.organization_id, o.assigned_to, o.created_by, o.customer_id) then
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
    if p_data ? 'repeat_rule' then r.repeat_rule := p_data ->> 'repeat_rule'; end if;
    if p_data ? 'repeat_until' then
      -- Yalnız YYYY-AA-GG: date türü 'infinity' ve 'tomorrow' gibi değerleri de kabul eder
      if (p_data ->> 'repeat_until') !~ '^\d{4}-\d{2}-\d{2}$' or (p_data ->> 'repeat_until')::date > date '2100-12-31' then
        raise exception 'invalid_task' using errcode = '22023', hint = 'Tekrarın bitiş tarihi geçersiz.';
      end if;
      r.repeat_until := (p_data ->> 'repeat_until')::date;
    end if;
  exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format or cannot_coerce then
    raise exception 'invalid_task' using errcode = '22023', hint = 'Geçersiz değer.';
  end;
  if r.title is null or char_length(btrim(r.title)) = 0 then
    raise exception 'invalid_task' using errcode = '22023', hint = 'Görev başlığı yazın.';
  end if;

  -- Tekrar: son tarih zorunlu. Aylıkta ayın günü saklanır (31 → 28 Şubat → 31 Mart); son tarih günü değişirse yeni gün geçerlidir
  if r.repeat_rule is null then
    r.repeat_until := null;
    r.repeat_day := null;
  else
    if r.due_at is null then
      raise exception 'invalid_task' using errcode = '22023', hint = 'Tekrarlayan görev için son tarih seçin.';
    end if;
    if p_data ? 'repeat_until' and r.repeat_until < public.crm_local_date(r.due_at) then
      raise exception 'invalid_task' using errcode = '22023', hint = 'Tekrarın bitişi son tarihten önce olamaz.';
    end if;
    if r.repeat_rule <> 'monthly' then
      r.repeat_day := null;
    elsif p_id is null or o.repeat_rule is distinct from 'monthly'
          or public.crm_local_date(r.due_at) is distinct from public.crm_local_date(o.due_at) then
      r.repeat_day := extract(day from public.crm_local_date(r.due_at));
    end if;
  end if;

  -- Atama yetkisi: sorumluyu serbestçe belirlemek YALNIZ sahip / yöneticidedir ("Tümü" görünürlüğü devretme hakkı vermez).
  -- Danışman: yeni görevi yalnız kendine açar; mevcut görevde sorumluyu değiştiremez. Tek istisna: sorumlusuz (havuz)
  -- görevi KENDİNE alabilir. Kendi görevini havuza bırakamaz, başkasının görevini üstüne alamaz.
  if not v_mgr then
    if p_id is null then
      if r.assigned_to is distinct from v_uid then
        raise exception 'forbidden_assignment' using errcode = '42501', hint = 'Görevi yalnız kendinize atayabilirsiniz.';
      end if;
    elsif r.assigned_to is distinct from o.assigned_to and not (o.assigned_to is null and r.assigned_to = v_uid) then
      raise exception 'forbidden_assignment' using errcode = '42501',
        hint = 'Görev sorumlusunu yalnız ofis sahibi ya da yöneticisi değiştirebilir.';
    end if;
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
        jsonb_build_object('status', r.status, 'priority', r.priority, 'assigned_to', r.assigned_to, 'due_at', r.due_at, 'all_day', r.all_day)
        || case when r.repeat_rule is null then '{}'::jsonb else jsonb_build_object('repeat_rule', r.repeat_rule) end);
      return jsonb_build_object('id', r.id, 'version', r.version, 'status', 'created');
    end if;

    update public.tasks t set
      title = r.title, notes = r.notes, due_at = r.due_at, all_day = r.all_day, remind_at = r.remind_at, priority = r.priority,
      assigned_to = r.assigned_to, customer_id = r.customer_id, lead_id = r.lead_id, property_id = r.property_id,
      appointment_id = r.appointment_id, repeat_rule = r.repeat_rule, repeat_until = r.repeat_until, repeat_day = r.repeat_day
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
  if r.repeat_rule is distinct from o.repeat_rule then v_changes := v_changes || jsonb_build_object('repeat_rule', jsonb_build_array(o.repeat_rule, r.repeat_rule)); end if;
  if r.repeat_until is distinct from o.repeat_until then v_changes := v_changes || jsonb_build_object('repeat_until', jsonb_build_array(o.repeat_until, r.repeat_until)); end if;
  perform public._crm_task_event(r, 'updated', v_changes);
  return jsonb_build_object('id', r.id, 'version', r.version, 'status', 'updated');
end;
$$;
revoke all on function public.crm_save_task(uuid, integer, uuid, jsonb) from public, anon;
grant execute on function public.crm_save_task(uuid, integer, uuid, jsonb) to authenticated;

-- 20270308000001_task_scope.sql tanımına yalnız sıradaki görevin açılması ve geri alınması eklendi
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
  v_repeat jsonb;
  v_changes jsonb;
  n public.tasks;
  v_son public.tasks;
  v_from_rule text;
  v_next uuid;
begin
  if v_uid is null or p_status is null or p_status not in ('open', 'done', 'cancelled') then
    raise exception 'invalid_task' using errcode = '22023';
  end if;
  -- Tekrarlayan görevde müşteri satırı görevden ÖNCE kilitlenir (müşteri silme / birleştirme de bu sırayla kilitler)
  if p_status <> 'cancelled' then
    perform 1 from public.customers c
      where c.id = (select t.customer_id from public.tasks t where t.id = p_id and t.repeat_rule is not null
                       and t.organization_id in (select public.crm_task_org_ids(false)))
      for share;
  end if;
  select * into r from public.tasks t where t.id = p_id for update;
  if r.id is null or not public.has_org_permission(r.organization_id, 'leads.update')
     or r.organization_id not in (select public.crm_task_org_ids(false))
     or not public.crm_task_visible(r.organization_id, r.assigned_to, r.created_by, r.customer_id) then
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
  v_changes := jsonb_build_object('status', jsonb_build_array(v_from, p_status));
  if p_status = 'done' and v_from = 'open' and r.repeat_rule is not null then
    -- Sıradaki tek görev, tamamlamayla aynı işlemde açılır; görev satırı kilitli olduğu için ikinci kez açılamaz
    v_repeat := public._crm_task_repeat(r);
    r.repeat_next := (v_repeat ->> 'id')::uuid;
  elsif p_status = 'open' and r.repeat_next is not null then
    -- Yeniden açma. Tekrarı her zaman en çok BİR görev taşır:
    --   undone   el değmemiş sıradaki görev geri alınır, tekrar bu görevde kalır
    --   kept     değişmiş sıradaki ya da ondan sonra açılan bir görev tekrarı sürdürüyor; bu görev tekrarlanmaz
    --   resumed  sıradaki iptal edilmiş: tekrar bu göreve döner, ondan sonraki kapanmış görevler sonradan açılırsa tekrarlanmaz
    --   stopped  sıradakinin tekrarı kaldırılmış ya da sonraki görevler tamamlanıp tekrar durmuş; bu görev de tekrarlanmaz
    delete from public.tasks t where t.id = r.repeat_next and t.status = 'open' and t.version = 1;
    select * into n from public.tasks t where t.id = r.repeat_next for update;
    v_son := n;
    while v_son.status <> 'open' and v_son.repeat_next is not null loop
      select * into v_son from public.tasks t where t.id = v_son.repeat_next for update;
    end loop;
    if n.id is null then
      v_repeat := jsonb_build_object('state', 'undone');
    elsif n.status = 'cancelled' and not coalesce(v_son.status = 'open' and v_son.repeat_rule is not null, false) then
      v_repeat := jsonb_build_object('state', 'resumed');
      while n.id is not null loop
        v_next := n.repeat_next;
        if n.repeat_rule is not null then
          v_from_rule := n.repeat_rule;
          update public.tasks t set repeat_rule = null, repeat_until = null, repeat_day = null, repeat_next = null where t.id = n.id returning * into n;
          perform public._crm_task_event(n, 'updated', jsonb_build_object('repeat_rule', jsonb_build_array(v_from_rule, null)));
        end if;
        select * into n from public.tasks t where t.id = v_next;
      end loop;
    else
      v_repeat := jsonb_build_object('state', case when v_son.status = 'open' and v_son.repeat_rule is not null then 'kept' else 'stopped' end);
      v_changes := v_changes || jsonb_build_object('repeat_rule', jsonb_build_array(r.repeat_rule, null));
      r.repeat_rule := null;
      r.repeat_until := null;
      r.repeat_day := null;
    end if;
    r.repeat_next := null;
  end if;
  update public.tasks t set status = p_status, repeat_rule = r.repeat_rule, repeat_until = r.repeat_until, repeat_day = r.repeat_day,
         repeat_next = r.repeat_next
   where t.id = r.id;
  select * into r from public.tasks t where t.id = p_id;
  perform public._crm_task_event(r, case p_status when 'done' then 'completed' when 'cancelled' then 'cancelled' else 'reopened' end, v_changes);
  return jsonb_build_object('id', r.id, 'version', r.version, 'status', 'updated', 'task_status', r.status)
    || case when v_repeat is null then '{}'::jsonb else jsonb_build_object('repeat', v_repeat - 'id') end;
end;
$$;
revoke all on function public.crm_set_task_status(uuid, integer, text) from public, anon;
grant execute on function public.crm_set_task_status(uuid, integer, text) to authenticated;

notify pgrst, 'reload schema';
-- ---- gövde sonu

do $kontrol$
begin
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_save_task(uuid,integer,uuid,jsonb)')), 'yok') <> 'ad5773a19c86f305c3c546d93554927c' or coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_set_task_status(uuid,integer,text)')), 'yok') <> '0d336d615404f07b9b2bb69bf26a6bf1' or coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_task_next_due(timestamptz,boolean,text,smallint,timestamptz)')), 'yok') <> '55b1025f413f6e603671693195964eaf' or coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public._crm_task_repeat(public.tasks)')), 'yok') <> 'ac372ed53320813759b96706d7b4ea07' or (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'tasks' and column_name in ('repeat_rule', 'repeat_until', 'repeat_day', 'repeat_next')) <> 4 or (select count(*) from pg_constraint where conrelid = to_regclass('public.tasks') and conname in ('tasks_repeat_rule_check', 'tasks_repeat_day_check', 'tasks_repeat_consistent') and convalidated) <> 3 or (select count(*) from pg_proc p where (p.oid = to_regprocedure('public.crm_task_next_due(timestamptz,boolean,text,smallint,timestamptz)') and not p.prosecdef or p.oid = to_regprocedure('public._crm_task_repeat(public.tasks)') and p.prosecdef) and p.proconfig = array['search_path=""'] and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and has_function_privilege('service_role', p.oid, 'execute')) <> 2 or (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.crm_save_task(uuid,integer,uuid,jsonb)'), to_regprocedure('public.crm_set_task_status(uuid,integer,text)')) and p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')) <> 2 then
    raise exception 'KONTROL: gövde, sütun, kısıt, kip ya da yetki beklenen değil; işlem geri alınıyor';
  end if;
  if (select ozellik from tr_once) is distinct from (select string_agg(concat_ws(' · ', p.oid::regprocedure::text, 'sahip ' || pg_get_userbyid(p.proowner), case when p.prosecdef then 'definer' else 'invoker' end, p.provolatile::text, coalesce(array_to_string(p.proconfig, ','), 'ayar yok'), coalesce((select string_agg(x.a, ',' order by x.a) from (select unnest(p.proacl)::text as a) x), 'varsayılan yetki')), ' | ' order by p.proname) from pg_proc p where p.oid in (to_regprocedure('public.crm_save_task(uuid,integer,uuid,jsonb)'), to_regprocedure('public.crm_set_task_status(uuid,integer,text)'))) then
    raise exception 'KONTROL: fonksiyonların sahibi ya da yetkisi değişti; işlem geri alınıyor';
  end if;
  if (select sayilar from tr_once) is distinct from (select concat_ws(' / ', (select count(*) from public.tasks), (select count(*) from public.tasks where status = 'open'), (select count(*) from public.task_events))) then
    raise exception 'KONTROL: görev sayıları işlem sırasında değişti; işlem geri alınıyor, yeniden deneyin';
  end if;
end
$kontrol$;

commit;
