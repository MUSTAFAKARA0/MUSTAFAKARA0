-- P2-C1 03 · PARÇA 3/5 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin if to_regclass('public.tasks_after_write') is null and not exists (select 1 from pg_proc where proname = 'tasks_after_write' and pronamespace = 'public'::regnamespace) then raise exception 'DUR: önce PARÇA 2 çalıştırılmalı'; end if; end $sira$;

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

commit;
select 'PARÇA 3/5 TAMAM' as durum;
