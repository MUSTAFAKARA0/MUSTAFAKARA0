-- P2-C2 03 · PARÇA 2/2 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin if to_regclass('public.crm_set_morning_digest') is null and not exists (select 1 from pg_proc where proname = 'crm_set_morning_digest' and pronamespace = 'public'::regnamespace) then raise exception 'DUR: önce PARÇA 1 çalıştırılmalı'; end if; end $sira$;

-- -----------------------------------------------------------------------------
-- (5) Gönderim: al (claim) → içerik (compose) → bitir (finish). Yalnız sunucu anahtarı.
-- -----------------------------------------------------------------------------
-- Bugünün (yerel) gönderimlerini oluşturur ve en çok p_limit satırı bu çalıştırmaya ayırır. Yerel 12:00 sonrası
-- bekleyenler 'expired' olur; geçmiş günler hiç gönderilmez. Uygunluğunu yitiren 'skipped' olur.
create or replace function public.digest_claim(p_now timestamptz default now(), p_limit integer default 50)
returns table (run_id bigint, user_id uuid, organization_id uuid, local_date date, attempt smallint)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_date date := public.crm_local_date(p_now);
  v_late boolean := (p_now at time zone 'Europe/Istanbul')::time >= time '12:00';
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
begin
  -- Eski kayıtlar ve süresi geçenler (sonradan gönderim yok)
  delete from public.digest_runs r where r.local_date < v_date - 90;
  update public.digest_runs r set status = 'expired', claimed_at = null, updated_at = now()
   where r.status in ('pending', 'failed', 'sending') and (r.local_date < v_date or v_late);
  if v_late then
    return;
  end if;

  insert into public.digest_runs (user_id, organization_id, local_date)
  select d.user_id, d.organization_id, v_date
    from public.digest_prefs d
   where d.morning_digest
     -- Yalnız bugün satırı olmayanlar denetlenir (her toplu çağrıda bütün tercihler yeniden taranmaz)
     and not exists (select 1 from public.digest_runs x where x.user_id = d.user_id and x.organization_id = d.organization_id and x.local_date = v_date)
     and public.digest_eligible(d.user_id, d.organization_id)
  on conflict (user_id, organization_id, local_date) do nothing;

  update public.digest_runs r set status = 'skipped', claimed_at = null, error_code = 'not_eligible', updated_at = now()
   where r.local_date = v_date and r.status in ('pending', 'failed')
     and not public.digest_eligible(r.user_id, r.organization_id);

  return query
  with picked as (
    select r.id
      from public.digest_runs r
     where r.local_date = v_date
       and r.attempts < 3
       -- Başarısız deneme hemen yeniden alınmaz (en az 20 sn ara); yarıda kalan gönderim 10 dk sonra yeniden alınır
       and (r.status = 'pending'
            or (r.status = 'failed' and r.claimed_at < p_now - interval '20 seconds')
            or (r.status = 'sending' and r.claimed_at < p_now - interval '10 minutes'))
     order by r.id
     for update skip locked
     limit v_limit
  )
  update public.digest_runs r
     set status = 'sending', attempts = r.attempts + 1, claimed_at = p_now, updated_at = now()
    from picked
   where r.id = picked.id
  returning r.id, r.user_id, r.organization_id, r.local_date, r.attempts;
end;
$$;
revoke all on function public.digest_claim(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.digest_claim(timestamptz, integer) to service_role;

-- İçerik: yalnız sayılar, alıcının rolü, P2-A görünürlüğü ve paket kümesiyle. Uygun değilse null (gönderilmez).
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
           and ((t.all_day and t.due_at < v_start) or (not t.all_day and t.due_at < now()))) else 0 end,
    'today_tasks', case when v_tasks then (
        select count(*) from public.tasks t
         where t.organization_id = r.organization_id and t.assigned_to = r.user_id and t.status = 'open'
           and t.due_at >= v_start and t.due_at < v_end) else 0 end,
    'priority_tasks', case when v_tasks then (
        select count(*) from public.tasks t
         where t.organization_id = r.organization_id and t.assigned_to = r.user_id and t.status = 'open' and t.priority = 'high') else 0 end,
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

-- Sonuç: sent / failed / skipped. Kısa hata kodu (kişisel veri yok); sayılar yalnız tam sayı.
create or replace function public.digest_finish(p_run bigint, p_status text, p_error text default null, p_counts jsonb default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_status not in ('sent', 'failed', 'skipped') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  update public.digest_runs r
     set status = p_status,
         sent_at = case when p_status = 'sent' then now() end,
         error_code = case when p_status = 'sent' then null else left(regexp_replace(lower(coalesce(p_error, 'unknown')), '[^a-z0-9_]', '_', 'g'), 40) end,
         counts = case when p_counts is null then r.counts
                       else (select jsonb_object_agg(k, least(greatest(floor((v #>> '{}')::numeric), 0), 1000000)::bigint) from jsonb_each(p_counts) e(k, v)
                              where jsonb_typeof(v) = 'number' and k ~ '^[a-z_]{1,30}$') end,
         -- Başarısızda son talep anı korunur (yeniden deneme aralığı ona göre)
         claimed_at = case when p_status = 'failed' then r.claimed_at end,
         updated_at = now()
   where r.id = p_run and r.status = 'sending';
  return found;
end;
$$;
revoke all on function public.digest_finish(bigint, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.digest_finish(bigint, text, text, jsonb) to service_role;

notify pgrst, 'reload schema';


do $kontrol$
begin
  if (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('digest_prefs', 'digest_runs') and c.relrowsecurity) <> 2
     or not (to_regprocedure('public.digest_eligible(uuid,uuid)') is not null and to_regprocedure('public.crm_set_morning_digest(uuid,boolean)') is not null and to_regprocedure('public.digest_claim(timestamp with time zone,integer)') is not null and to_regprocedure('public.digest_compose(bigint)') is not null and to_regprocedure('public.digest_finish(bigint,text,text,jsonb)') is not null)
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.digest_claim(timestamp with time zone,integer)')) is distinct from '519a58c6f9cfa84394880cb6695b1993'
     or not (not has_table_privilege('authenticated', 'public.digest_prefs', 'insert') and not has_table_privilege('authenticated', 'public.digest_prefs', 'update')
                and not has_table_privilege('authenticated', 'public.digest_runs', 'select') and not has_table_privilege('anon', 'public.digest_prefs', 'select')
                and not has_function_privilege('authenticated', 'public.digest_claim(timestamp with time zone,integer)', 'execute') and not has_function_privilege('authenticated', 'public.digest_compose(bigint)', 'execute')
                and not has_function_privilege('authenticated', 'public.digest_finish(bigint,text,text,jsonb)', 'execute')
                and not has_function_privilege('anon', 'public.crm_set_morning_digest(uuid,boolean)', 'execute')
                and has_function_privilege('authenticated', 'public.crm_set_morning_digest(uuid,boolean)', 'execute'))
     or not ((select count(*) from public.plan_features where feature_key = 'notify.morning_digest') = 2
                and not exists (select 1 from public.plan_features where feature_key = 'notify.morning_digest' and plan_id = 'baslangic')) then
    raise exception 'KONTROL: tablolar, fonksiyonlar, gövde özeti, yetkiler ya da paket satırı beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;
commit;

-- Sonuç (yeni tablo SQL Editor ön analizinde reddedildiği için çalışma anında okunur)
select coalesce((select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.digest_prefs', false, false, '') columns n text path 'n') x limit 1), 0) as tercih_sayisi,
       (select count(*) from public.customers) as musteri_sayisi;
