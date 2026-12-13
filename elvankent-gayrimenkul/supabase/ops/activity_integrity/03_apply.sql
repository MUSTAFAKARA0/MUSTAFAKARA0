-- =============================================================================
-- Etkinlik kaydı bütünlüğü ve talep devri kaydı — 3/5 UYGULAMA: supabase/pending/20270115000001_activity_integrity.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Mevcut veri DEĞİŞMEZ. Telefonda SQL Editor büyük dosyada donarsa aynı gövde 03_parca_1…N.sql dosyalarındadır.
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
  if to_regclass('public.digest_runs') is null then raise exception 'DUR: ön koşul eksik — P2-C2 (calendar_digest) canlıda olmalı'; end if;
  if not (to_regclass('public.lead_activities') is not null and to_regclass('public.leads') is not null and to_regclass('public.lead_stage_events') is not null
            and to_regprocedure('public.crm_feature_check(uuid,text)') is not null and to_regprocedure('public.crm_customer_timeline(uuid,integer)') is not null
            and exists (select 1 from pg_enum where enumtypid = 'public.lead_activity_kind'::regtype and enumlabel = 'system')) then raise exception 'DUR: çalışma anı bağımlılığı eksik'; end if;
end
$koruma$;

-- ---- 20270115000001_activity_integrity ------------------------------------------------
-- -----------------------------------------------------------------------------
-- (1) Yürürlük anı
-- -----------------------------------------------------------------------------
alter table public.platform_settings add column if not exists activity_integrity_since timestamptz;
update public.platform_settings set activity_integrity_since = now() where id and activity_integrity_since is null;

-- -----------------------------------------------------------------------------
-- (2) İstemci eklemelerinde sahip, zaman, tür ve üst veri zorlanır
-- -----------------------------------------------------------------------------
create or replace function public.crm_activity_integrity()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- İZİN LİSTESİ: yalnız sunucu anahtarı (service_role) ve tanımlayıcı (security definer) fonksiyonların sahibi güvenilir yoldur.
  -- Başka her rol (authenticated, anon ya da ileride eklenecek bir rol) zorlamaya tabidir. Kural: tanımlayıcı bir fonksiyon bu
  -- tabloya KULLANICI GİRDİSİ olarak kind / metadata / created_by / created_at yazmaz.
  if current_user in ('service_role', 'postgres', 'supabase_admin') then
    return new;
  end if;
  if new.kind::text not in ('note', 'call', 'whatsapp', 'email', 'meeting') then
    raise exception 'activity_kind_forbidden' using errcode = '42501',
      hint = 'Sistem kayıtları yalnız sunucu tarafından oluşturulur.';
  end if;
  new.created_by := (select auth.uid());
  new.created_at := now();
  new.metadata := '{}'::jsonb;
  return new;
end;
$$;

revoke all on function public.crm_activity_integrity() from public, anon, authenticated;

drop trigger if exists a0_activity_integrity on public.lead_activities;
create trigger a0_activity_integrity before insert on public.lead_activities
  for each row execute function public.crm_activity_integrity();

-- -----------------------------------------------------------------------------
-- (3) Talep devri kaydı — sorumlu değişikliğiyle aynı işlemde
-- -----------------------------------------------------------------------------
create or replace function public.crm_lead_assignment_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old uuid := case when tg_op = 'UPDATE' then old.assigned_to end;
  v_uid uuid := (select auth.uid());
begin
  if new.assigned_to is not distinct from v_old then
    return null;
  end if;
  insert into public.lead_activities (organization_id, lead_id, kind, body, metadata, created_by)
  values (new.organization_id, new.id, 'system', null,
          jsonb_build_object(
            'event', 'assignment',
            'action', case when v_old is null then 'initial' when new.assigned_to is null then 'unassign' else 'transfer' end,
            'from', v_old,
            'to', new.assigned_to,
            'actor', case when v_uid is null then 'system' else 'user' end),
          v_uid);
  return null;
end;
$$;

revoke all on function public.crm_lead_assignment_log() from public, anon, authenticated;

drop trigger if exists zz_lead_assignment_log on public.leads;
create trigger zz_lead_assignment_log after insert or update of assigned_to on public.leads
  for each row execute function public.crm_lead_assignment_log();

-- -----------------------------------------------------------------------------
-- (4) Müşteri zaman çizelgesi: devir kayıtları ayrı tür ('assignment') olarak, kronolojik.
--     P2-B gövdesi AYNEN korunur; yalnız devir satırları 'activity' yerine 'assignment' döner.
--     İzin / RLS değişmez (invoker; crm.timeline paket denetimi aynı).
-- -----------------------------------------------------------------------------
create or replace function public.crm_customer_timeline(p_customer uuid, p_limit integer default 100)
returns table(at timestamptz, kind text, lead_id uuid, ref_id text, title text, detail jsonb)
language plpgsql
stable
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_org uuid;
begin
  -- Müşteri çağıran için görünmüyorsa (RLS) boş döner
  select c.organization_id into v_org from public.customers c where c.id = p_customer;
  if v_org is null then
    return;
  end if;
  perform public.crm_feature_check(v_org, 'crm.timeline');
  return query
  select * from (
    select l.created_at, 'lead_created', l.id, l.id::text, coalesce(l.intent::text, 'other'), jsonb_build_object('source', l.source)
      from public.leads l where l.customer_id = p_customer and l.deleted_at is null
    union all
    select e.created_at, 'stage_changed', e.lead_id, e.id::text, coalesce(ts.name, 'Kapatıldı'),
           jsonb_build_object('from', fs.name, 'to', coalesce(ts.name, 'Kapatıldı'), 'outcome', e.outcome, 'lost_reason', e.lost_reason, 'by', e.changed_by)
      from public.lead_stage_events e
      join public.leads l on l.id = e.lead_id and l.customer_id = p_customer and l.deleted_at is null
      left join public.pipeline_stages fs on fs.id = e.from_stage_id
      left join public.pipeline_stages ts on ts.id = e.to_stage_id
    union all
    select a.created_at, 'activity', a.lead_id, a.id::text, a.kind::text, jsonb_build_object('body', left(a.body, 500), 'by', a.created_by)
      from public.lead_activities a
      join public.leads l on l.id = a.lead_id and l.customer_id = p_customer and l.deleted_at is null
     where a.kind <> 'status_change' and not (a.kind = 'system' and a.metadata ->> 'event' = 'assignment')
    union all
    select a.created_at, 'assignment', a.lead_id, a.id::text, a.metadata ->> 'action',
           jsonb_build_object('from', a.metadata ->> 'from', 'to', a.metadata ->> 'to', 'by', a.created_by, 'actor', a.metadata ->> 'actor')
      from public.lead_activities a
      join public.leads l on l.id = a.lead_id and l.customer_id = p_customer and l.deleted_at is null
     where a.kind = 'system' and a.metadata ->> 'event' = 'assignment'
    union all
    select ap.scheduled_at, 'appointment', ap.lead_id, ap.id::text, ap.status::text, jsonb_build_object('duration', ap.duration_minutes)
      from public.appointments ap where ap.customer_id = p_customer
    union all
    select c.created_at, 'collection', null::uuid, c.id::text, c.title, jsonb_build_object('revoked', c.revoked_at is not null, 'views', c.view_count)
      from public.collections c where c.customer_id = p_customer
  ) t (at, kind, lead_id, ref_id, title, detail)
  order by t.at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 300);
end;
$$;

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not (exists (select 1 from pg_trigger where tgrelid = to_regclass('public.lead_activities') and tgname = 'a0_activity_integrity' and not tgisinternal) and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.leads') and tgname = 'zz_lead_assignment_log' and not tgisinternal)
          and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings' and column_name = 'activity_integrity_since')
          and (select activity_integrity_since is not null from public.platform_settings where id)) or not ((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_activity_integrity()')) is not distinct from '17467d07badd588a0cfadbc48621e4cf' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_lead_assignment_log()')) is not distinct from 'a4efc7d8065e82b32f468ca1ccf242af'
          and not (select prosecdef from pg_proc where oid = to_regprocedure('public.crm_activity_integrity()'))
          and (select prosecdef from pg_proc where oid = to_regprocedure('public.crm_lead_assignment_log()'))
          and not has_function_privilege('authenticated', 'public.crm_activity_integrity()', 'execute')
          and not has_function_privilege('authenticated', 'public.crm_lead_assignment_log()', 'execute')
          and not has_table_privilege('authenticated', 'public.lead_activities', 'update') and not has_table_privilege('authenticated', 'public.lead_activities', 'delete')) then
    raise exception 'KONTROL: tetikleyiciler, fonksiyon gövde özetleri, yetkiler ya da yürürlük anı beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

-- Sonuç: geriye dönük kayıt üretilmedi (etkinlik sayısı 02 ile aynı olmalı)
select (select count(*) from public.lead_activities) as etkinlik_sayisi, (select count(*) from public.leads) as talep_sayisi;
