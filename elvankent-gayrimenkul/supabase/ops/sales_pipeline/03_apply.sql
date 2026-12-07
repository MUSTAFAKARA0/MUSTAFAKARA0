-- =============================================================================
-- Satış aşamaları, Kanban ve zaman çizelgesi — 3/5 UYGULAMA: supabase/pending/20261215000001_sales_pipeline.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Her ofise 8 standart aşama eklenir; açık talepler durumlarına karşılık gelen aşamaya yerleşir (updated_at korunur). Talep
-- listesi ve durumlar aynen kalır. Kanban ve özel aşamalar yalnız Profesyonel / Kurumsal pakette görünür.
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
  if to_regclass('public.crm_settings') is null or to_regprocedure('public.crm_all_org_ids()') is null then
    raise exception 'DUR: ön koşul eksik — P2-A (customer_management) canlıda olmalı';
  end if;
  if to_regprocedure('public.org_has_feature_core(uuid,text)') is null or to_regprocedure('public.org_entitlement_core(uuid)') is null then
    raise exception 'DUR: ön koşul eksik — P2-0 ve L canlıda olmalı';
  end if;
end
$koruma$;

-- ---- 20261215000001_sales_pipeline ----------------------------------------------
create table if not exists public.pipeline_stages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  system_key text check (system_key is null or system_key in ('new', 'contacted', 'meeting', 'appointment', 'follow_up', 'negotiation', 'won', 'lost')),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  kind text not null default 'open' check (kind in ('open', 'won', 'lost')),
  sort_order integer not null default 0 check (sort_order between 0 and 10000),
  archived_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pipeline_stages_terminal_system check ((kind = 'won') = (system_key is not distinct from 'won') and (kind = 'lost') = (system_key is not distinct from 'lost'))
);
create unique index if not exists pipeline_stages_org_system_idx on public.pipeline_stages (organization_id, system_key) where system_key is not null;
create unique index if not exists pipeline_stages_org_name_idx on public.pipeline_stages (organization_id, lower(btrim(name))) where archived_at is null;
create index if not exists pipeline_stages_org_sort_idx on public.pipeline_stages (organization_id, sort_order);

-- Standart aşamalar (tüm paketler). Sıra boşluklu: özel aşamalar araya eklenebilir.
create or replace function public.seed_pipeline_stages(p_org uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.pipeline_stages (organization_id, system_key, name, kind, sort_order)
  select p_org, s.key, s.name, s.kind, s.ord
    from (values ('new', 'Yeni', 'open', 10), ('contacted', 'İletişim kuruldu', 'open', 20), ('meeting', 'Görüşme', 'open', 30),
                 ('appointment', 'Randevu / gösterim', 'open', 40), ('follow_up', 'Takipte', 'open', 50),
                 ('negotiation', 'Pazarlık / teklif', 'open', 60), ('won', 'Kazanıldı', 'won', 900), ('lost', 'Kaybedildi', 'lost', 910))
         as s(key, name, kind, ord)
  on conflict do nothing;
$$;
revoke all on function public.seed_pipeline_stages(uuid) from public, anon, authenticated;

select public.seed_pipeline_stages(o.id) from public.organizations o;

create or replace function public.pipeline_stages_on_org_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.seed_pipeline_stages(new.id);
  return null;
end;
$$;
revoke all on function public.pipeline_stages_on_org_insert() from public, anon, authenticated;
drop trigger if exists organizations_pipeline_stages on public.organizations;
create trigger organizations_pipeline_stages after insert on public.organizations
  for each row execute function public.pipeline_stages_on_org_insert();

-- İstemci aşama yazımı: yetki (settings.manage), paket (crm.stages_custom) ve abonelik (yeni / düzenleme) tek noktada.
-- Yalnız denetler ve reddeder; hiçbir veri döndürmez.
create or replace function public.crm_stage_write_check(p_org uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  e record;
begin
  if p_org is null or not public.has_org_permission(p_org, 'settings.manage') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if coalesce((select ps.enforce_feature_matrix from public.platform_settings ps where ps.id), false)
     and not public.org_has_feature_core(p_org, 'crm.stages_custom') then
    raise exception 'plan_feature_missing' using errcode = 'P0001', hint = 'Özelleştirilebilir satış aşamaları paketinizde bulunmuyor.';
  end if;
  if coalesce((select ps.enforce_subscription_policy from public.platform_settings ps where ps.id), false) then
    select * into e from public.org_entitlement_core(p_org);
    if not coalesce(e.can_write, false) then
      raise exception 'subscription_restricted' using errcode = 'P0001', hint = 'Abonelik kısıtlı: satış aşamaları değiştirilemez.';
    end if;
  end if;
end;
$$;
revoke all on function public.crm_stage_write_check(uuid) from public, anon;
grant execute on function public.crm_stage_write_check(uuid) to authenticated;

-- Yapı kuralları (herkes için) + istemci yazımında yetki / paket / abonelik. ÇAĞIRAN yetkisiyle: doğrudan istemci isteğinde
-- current_user = authenticated; tohumlama ve migration'da (fonksiyon sahibi) yalnız yapı kuralları.
create or replace function public.pipeline_stage_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user = 'authenticated' then
    perform public.crm_stage_write_check(new.organization_id);
    if tg_op = 'INSERT' and (new.kind <> 'open' or new.system_key is not null or new.archived_at is not null) then
      raise exception 'forbidden' using errcode = '42501', hint = 'Yeni aşama yalnız açık (süren) aşama olabilir.';
    end if;
    if tg_op = 'INSERT' then
      new.created_by := (select auth.uid());
    end if;
  end if;
  if tg_op = 'UPDATE' then
    if new.organization_id <> old.organization_id or new.system_key is distinct from old.system_key or new.kind <> old.kind then
      raise exception 'organization_immutable' using errcode = '42501', hint = 'Aşamanın türü ve ofisi değiştirilemez.';
    end if;
    if old.archived_at is null and new.archived_at is not null then
      if old.kind <> 'open' or old.system_key in ('new', 'contacted', 'meeting', 'appointment', 'follow_up') then
        raise exception 'stage_required' using errcode = 'P0001', hint = 'Bu aşama talep durumlarıyla eşleşir ya da sonuç aşamasıdır; arşivlenemez.';
      end if;
      -- Çöp kutusundaki talepler de sayılır (geri yüklenince arşivli aşamada kalmasınlar)
      if exists (select 1 from public.leads l where l.stage_id = old.id and l.outcome is null) then
        raise exception 'stage_in_use' using errcode = 'P0001', hint = 'Bu aşamada açık talep var. Önce talepleri başka aşamaya taşıyın.';
      end if;
      if not exists (select 1 from public.pipeline_stages s where s.organization_id = old.organization_id and s.kind = 'open'
                       and s.archived_at is null and s.id <> old.id) then
        raise exception 'stage_required' using errcode = 'P0001', hint = 'En az bir açık aşama kalmalıdır.';
      end if;
    end if;
    new.updated_at := now();
  end if;
  return new;
end;
$$;
revoke all on function public.pipeline_stage_guard() from public, anon;
grant execute on function public.pipeline_stage_guard() to authenticated;

drop trigger if exists a1_pipeline_stage_guard on public.pipeline_stages;
create trigger a1_pipeline_stage_guard before insert or update on public.pipeline_stages
  for each row execute function public.pipeline_stage_guard();

alter table public.pipeline_stages enable row level security;
revoke all on public.pipeline_stages from anon, authenticated;
grant select on public.pipeline_stages to authenticated;
grant insert (organization_id, name, sort_order) on public.pipeline_stages to authenticated;
grant update (name, sort_order, archived_at) on public.pipeline_stages to authenticated;

drop policy if exists pipeline_stages_read on public.pipeline_stages;
create policy pipeline_stages_read on public.pipeline_stages for select to authenticated
  using (organization_id in (select public.user_org_ids('leads.read')));
drop policy if exists pipeline_stages_insert on public.pipeline_stages;
create policy pipeline_stages_insert on public.pipeline_stages for insert to authenticated
  with check (organization_id in (select public.user_org_ids('settings.manage')));
drop policy if exists pipeline_stages_update on public.pipeline_stages;
create policy pipeline_stages_update on public.pipeline_stages for update to authenticated
  using (organization_id in (select public.user_org_ids('settings.manage')))
  with check (organization_id in (select public.user_org_ids('settings.manage')));

-- -----------------------------------------------------------------------------
-- (2) Talep: aşama, sonuç, kayıp nedeni, tahmini değer, öncelik, sürüm
-- -----------------------------------------------------------------------------
alter table public.leads
  add column if not exists stage_id uuid references public.pipeline_stages (id),
  add column if not exists stage_changed_at timestamptz,
  add column if not exists outcome text,
  add column if not exists lost_reason text,
  add column if not exists lost_note text,
  add column if not exists expected_value numeric(14, 2),
  add column if not exists priority text not null default 'normal',
  add column if not exists version integer not null default 1;

alter table public.leads drop constraint if exists leads_outcome_check;
alter table public.leads add constraint leads_outcome_check check (outcome is null or outcome in ('won', 'lost'));
alter table public.leads drop constraint if exists leads_lost_reason_check;
alter table public.leads add constraint leads_lost_reason_check
  check (lost_reason is null or lost_reason in ('price', 'location', 'financing', 'competitor', 'not_responding', 'changed_mind', 'property_unavailable', 'other'));
alter table public.leads drop constraint if exists leads_lost_note_check;
alter table public.leads add constraint leads_lost_note_check check (lost_note is null or char_length(lost_note) <= 300);
alter table public.leads drop constraint if exists leads_expected_value_check;
alter table public.leads add constraint leads_expected_value_check check (expected_value is null or expected_value between 0 and 999999999999);
alter table public.leads drop constraint if exists leads_priority_check;
alter table public.leads add constraint leads_priority_check check (priority in ('low', 'normal', 'high'));
alter table public.leads drop constraint if exists leads_lost_reason_requires_lost;
alter table public.leads add constraint leads_lost_reason_requires_lost check ((outcome = 'lost') = (lost_reason is not null));

create index if not exists leads_org_stage_idx on public.leads (organization_id, stage_id) where deleted_at is null;
-- Pano (açık kartlar, en yeni hareket önce) ve 90 günlük kazanılan / kaybedilen özeti
create index if not exists leads_board_open_idx on public.leads (organization_id, stage_changed_at desc)
  where deleted_at is null and outcome is null and stage_id is not null;
create index if not exists leads_outcome_recent_idx on public.leads (organization_id, outcome, stage_changed_at)
  where deleted_at is null and outcome is not null;

-- Aşama kuralları (BEFORE): aşama aynı ofisten ve etkin olmalı; sonuç ve durum aşamadan türetilir; sürüm her güncellemede artar.
-- Ada göre aa0/aa1/aa2 (abonelik, paket, düzenleme kilidi) ve ab_ (atama) korumalarından SONRA çalışır.
create or replace function public.leads_stage_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.pipeline_stages;
  e record;
  v_client boolean := (select auth.uid()) is not null;
  v_move boolean := coalesce(current_setting('karay.stage_move', true), '') = 'on';
begin
  if tg_op = 'UPDATE' then
    new.version := old.version + 1;
  else
    new.version := 1;
  end if;

  if tg_op = 'INSERT' then
    -- Yeni talep: sonuç ve aşama zamanı istemciden alınmaz; açık talep durumuna karşılık gelen aşamaya yerleşir
    new.outcome := null;
    new.lost_reason := null;
    new.lost_note := null;
    new.stage_id := null;
    new.stage_changed_at := null;
    if new.status not in ('closed', 'cancelled') then
      select * into s from public.pipeline_stages p
       where p.organization_id = new.organization_id and p.system_key = coalesce(nullif(new.status::text, ''), 'new') and p.archived_at is null;
      if s.id is null then
        select * into s from public.pipeline_stages p where p.organization_id = new.organization_id and p.system_key = 'new';
      end if;
      new.stage_id := s.id;
      new.stage_changed_at := case when s.id is null then null else now() end;
    end if;
    return new;
  end if;

  -- Satış bilgisi (tahmini değer, öncelik) ve taşıma: kısıtlı abonelikte yeni ticari faaliyet kapalı
  if v_client and (v_move or new.expected_value is distinct from old.expected_value or new.priority is distinct from old.priority)
     and coalesce((select ps.enforce_subscription_policy from public.platform_settings ps where ps.id), false) then
    select * into e from public.org_entitlement_core(new.organization_id);
    if not coalesce(e.can_write, false) then
      raise exception 'subscription_restricted' using errcode = 'P0001', hint = 'Abonelik kısıtlı: satış aşaması ve satış bilgisi değiştirilemez.';
    end if;
  end if;

  if new.stage_id is not distinct from old.stage_id then
    -- Aşama değişmedi: sonuç alanları yalnız aşamayla değişir (istemci doğrudan "kazanıldı" yazamaz); zaman ve not korunur
    if new.outcome is distinct from old.outcome or new.lost_reason is distinct from old.lost_reason then
      raise exception 'invalid_stage_change' using errcode = 'P0001', hint = 'Sonuç yalnız aşama değiştirilerek belirlenir.';
    end if;
    new.stage_changed_at := old.stage_changed_at;
    new.lost_note := old.lost_note;
    if new.status is distinct from old.status then
      if new.status in ('new', 'contacted', 'meeting', 'appointment', 'follow_up') then
        -- Eski durum listesinden açık bir standart duruma geçiş: aşama da eşlenen standart aşamaya gelir (Kanban ile tutarlı)
        select * into s from public.pipeline_stages p
         where p.organization_id = new.organization_id and p.system_key = new.status::text and p.archived_at is null
         for share;
        if s.id is not null and s.id is distinct from old.stage_id then
          new.stage_id := s.id;
          new.stage_changed_at := now();
          new.outcome := null;
          new.lost_reason := null;
          new.lost_note := null;
        end if;
      elsif new.status in ('closed', 'cancelled') and old.outcome is null and old.stage_id is not null then
        -- Eski listeden kapatma / iptal (kısıtlı abonelikte de açık): talep panodan çıkar, sonuç uydurulmaz, geçmişe yazılır
        new.stage_id := null;
        new.stage_changed_at := now();
      end if;
    end if;
    return new;
  end if;

  -- Aşama değişiyor: yalnız taşıma işlemiyle (doğrudan stage_id yazımı sürüm denetimini atlardı)
  if v_client and not v_move then
    raise exception 'invalid_stage_change' using errcode = 'P0001', hint = 'Aşama yalnız taşıma işlemiyle değiştirilir.';
  end if;
  if new.stage_id is null then
    raise exception 'invalid_stage_change' using errcode = 'P0001', hint = 'Talep aşamasız bırakılamaz.';
  end if;
  -- Paylaşımlı kilit: eşzamanlı arşivleme ile taşıma birbirini görmeden geçemez
  select * into s from public.pipeline_stages p where p.id = new.stage_id for share;
  if s.id is null or s.organization_id <> new.organization_id then
    raise exception 'cross_tenant_reference' using errcode = '42501';
  end if;
  if s.archived_at is not null then
    raise exception 'stage_archived' using errcode = 'P0001', hint = 'Arşivlenmiş aşamaya taşınamaz.';
  end if;

  new.stage_changed_at := now();
  if s.kind = 'open' then
    new.outcome := null;
    new.lost_reason := null;
    new.lost_note := null;
    if s.system_key in ('new', 'contacted', 'meeting', 'appointment', 'follow_up') then
      new.status := s.system_key::public.lead_status;
    elsif new.status in ('closed', 'cancelled') then
      new.status := 'follow_up';
    end if;
  elsif s.kind = 'won' then
    new.outcome := 'won';
    new.lost_reason := null;
    new.lost_note := null;
    new.status := 'closed';
  else
    if new.lost_reason is null then
      raise exception 'lost_reason_required' using errcode = 'P0001', hint = 'Kaybedilen satış için neden seçin.';
    end if;
    new.outcome := 'lost';
    new.status := 'closed';
  end if;
  return new;
end;
$$;
revoke all on function public.leads_stage_guard() from public, anon, authenticated;

drop trigger if exists leads_stage_guard on public.leads;
create trigger leads_stage_guard before insert or update on public.leads
  for each row execute function public.leads_stage_guard();

-- Mevcut açık talepler: durumlarına karşılık gelen standart aşama. Veri taşımasıdır, kullanıcı işlemi değil: güncelleme zamanı,
-- aşama kuralı ve geçmiş tetikleyicileri bu UPDATE için kapatılır (updated_at korunur; aşama zamanı = son güncelleme; geçmiş
-- kaydı yazılmaz) ve hemen açılır. 03 tek işlemdir: hata olursa kapatma da geri alınır.
-- backfill:start
do $geçiş$
declare
  t text;
begin
  foreach t in array array['leads_updated_at', 'leads_stage_guard', 'leads_after_stage_change'] loop
    if exists (select 1 from pg_trigger where tgrelid = 'public.leads'::regclass and tgname = t and not tgisinternal) then
      execute format('alter table public.leads disable trigger %I', t);
    end if;
  end loop;
  update public.leads l set stage_id = s.id, stage_changed_at = coalesce(l.updated_at, l.created_at)
    from public.pipeline_stages s
   where l.stage_id is null and l.outcome is null and l.status in ('new', 'contacted', 'meeting', 'appointment', 'follow_up')
     and s.organization_id = l.organization_id and s.system_key = l.status::text;
  foreach t in array array['leads_updated_at', 'leads_stage_guard', 'leads_after_stage_change'] loop
    if exists (select 1 from pg_trigger where tgrelid = 'public.leads'::regclass and tgname = t and not tgisinternal) then
      execute format('alter table public.leads enable trigger %I', t);
    end if;
  end loop;
end
$geçiş$;
-- backfill:end

-- -----------------------------------------------------------------------------
-- (3) Aşama geçmişi (yalnız tetikleyiciyle yazılır)
-- -----------------------------------------------------------------------------
create table if not exists public.lead_stage_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  lead_id uuid not null references public.leads (id) on delete cascade,
  from_stage_id uuid references public.pipeline_stages (id) on delete set null,
  to_stage_id uuid references public.pipeline_stages (id) on delete set null,
  outcome text check (outcome is null or outcome in ('won', 'lost')),
  lost_reason text,
  changed_by uuid references auth.users (id) on delete set null,
  request_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists lead_stage_events_lead_idx on public.lead_stage_events (lead_id, created_at desc);
create index if not exists lead_stage_events_org_idx on public.lead_stage_events (organization_id, created_at desc);
create unique index if not exists lead_stage_events_request_idx on public.lead_stage_events (lead_id, request_id) where request_id is not null;

alter table public.lead_stage_events enable row level security;
revoke all on public.lead_stage_events from anon, authenticated;
grant select on public.lead_stage_events to authenticated;
drop policy if exists lead_stage_events_read on public.lead_stage_events;
create policy lead_stage_events_read on public.lead_stage_events for select to authenticated
  using (organization_id in (select public.user_org_ids('leads.read')));
-- P2-A görünürlüğü: bağlı talep çağıran için görünürse
drop policy if exists crm_scope on public.lead_stage_events;
create policy crm_scope on public.lead_stage_events as restrictive for all to authenticated
  using (organization_id in (select public.crm_all_org_ids()) or exists (select 1 from public.leads l where l.id = lead_id));

create or replace function public.leads_after_stage_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req text := nullif(current_setting('karay.stage_request', true), '');
begin
  if new.stage_id is distinct from old.stage_id then
    insert into public.lead_stage_events (organization_id, lead_id, from_stage_id, to_stage_id, outcome, lost_reason, changed_by, request_id)
    values (new.organization_id, new.id, old.stage_id, new.stage_id, new.outcome, new.lost_reason, (select auth.uid()),
            case when v_req ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then v_req::uuid end);
  end if;
  return null;
end;
$$;
revoke all on function public.leads_after_stage_change() from public, anon, authenticated;

drop trigger if exists leads_after_stage_change on public.leads;
-- "update of stage_id" değil: aşama, durum eşlemesiyle BEFORE tetikleyicide de değişebilir (WHEN, BEFORE'dan sonraki satıra bakar)
create trigger leads_after_stage_change after update on public.leads
  for each row when (old.stage_id is distinct from new.stage_id) execute function public.leads_after_stage_change();

-- -----------------------------------------------------------------------------
-- (4) Taşıma, sıralama, özet ve zaman çizelgesi — ÇAĞIRAN yetkisiyle (RLS ve P2-A görünürlüğü geçerli)
-- -----------------------------------------------------------------------------
create or replace function public.crm_move_lead(p_lead uuid, p_stage uuid, p_version integer, p_request uuid default null,
                                                p_lost_reason text default null, p_lost_note text default null)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_version integer;
  v_stage uuid;
  v_to uuid;
begin
  if p_lead is null or p_stage is null or p_version is null
     or (p_lost_reason is not null and p_lost_reason not in ('price', 'location', 'financing', 'competitor', 'not_responding',
                                                               'changed_mind', 'property_unavailable', 'other')) then
    raise exception 'invalid_stage_change' using errcode = '22023';
  end if;
  -- Tekrar eden istek: aynı kimlikle uygulanmış taşıma yeniden uygulanmaz (farklı hedefle aynı kimlik reddedilir)
  if p_request is not null then
    select e.to_stage_id into v_to from public.lead_stage_events e where e.lead_id = p_lead and e.request_id = p_request;
    if found then
      if v_to is distinct from p_stage then
        raise exception 'invalid_stage_change' using errcode = '22023', hint = 'İstek kimliği başka bir taşımada kullanılmış.';
      end if;
      select l.version, l.stage_id into v_version, v_stage from public.leads l where l.id = p_lead;
      return jsonb_build_object('lead', p_lead, 'stage', v_stage, 'version', v_version, 'status', 'duplicate');
    end if;
  end if;
  -- Zaten o aşamada: değişiklik yok
  select l.version, l.stage_id into v_version, v_stage from public.leads l where l.id = p_lead and l.deleted_at is null;
  if found and v_stage = p_stage and v_version = p_version then
    return jsonb_build_object('lead', p_lead, 'stage', v_stage, 'version', v_version, 'status', 'unchanged');
  end if;
  v_version := null;
  perform set_config('karay.stage_request', coalesce(p_request::text, ''), true);
  perform set_config('karay.stage_move', 'on', true);
  update public.leads
     set stage_id = p_stage,
         lost_reason = p_lost_reason,
         lost_note = nullif(btrim(coalesce(p_lost_note, '')), '')
   where id = p_lead and version = p_version and deleted_at is null
  returning version, stage_id into v_version, v_stage;
  perform set_config('karay.stage_move', '', true);
  perform set_config('karay.stage_request', '', true);
  if v_version is null then
    -- Aynı istek eşzamanlı uygulanmış olabilir (satır kilidini bekleyen ikinci çağrı): tekrar olarak yanıtla
    if p_request is not null and exists (select 1 from public.lead_stage_events e where e.lead_id = p_lead and e.request_id = p_request and e.to_stage_id = p_stage) then
      select l.version, l.stage_id into v_version, v_stage from public.leads l where l.id = p_lead;
      return jsonb_build_object('lead', p_lead, 'stage', v_stage, 'version', v_version, 'status', 'duplicate');
    end if;
    if exists (select 1 from public.leads l where l.id = p_lead and l.deleted_at is null) then
      raise exception 'version_conflict' using errcode = 'P0001', hint = 'Talep siz açtıktan sonra değişti. Sayfa yenilendi; tekrar deneyin.';
    end if;
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return jsonb_build_object('lead', p_lead, 'stage', v_stage, 'version', v_version, 'status', 'moved');
end;
$$;
revoke all on function public.crm_move_lead(uuid, uuid, integer, uuid, text, text) from public, anon;
grant execute on function public.crm_move_lead(uuid, uuid, integer, uuid, text, text) to authenticated;

create or replace function public.crm_reorder_stages(p_org uuid, p_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_org is null or p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 50 then
    raise exception 'invalid_stage_change' using errcode = '22023';
  end if;
  -- Önce yetki / paket / abonelik (başka ofisin kilidi beklenemez)
  perform public.crm_stage_write_check(p_org);
  -- Aynı ofiste eşzamanlı iki sıralama birbirini ezmez (sırayla uygulanır)
  perform pg_advisory_xact_lock(hashtextextended('karay.stages:' || p_org::text, 0));
  -- Liste, ofisin etkin açık aşamalarının tamamı olmalı (eksik, fazla, tekrar ya da başka ofis yok)
  if (select count(distinct x) from unnest(p_ids) x) <> cardinality(p_ids)
     or (select count(*) from public.pipeline_stages s where s.organization_id = p_org and s.kind = 'open' and s.archived_at is null) <> cardinality(p_ids)
     or (select count(*) from public.pipeline_stages s where s.organization_id = p_org and s.kind = 'open' and s.archived_at is null and s.id = any (p_ids)) <> cardinality(p_ids) then
    raise exception 'invalid_stage_change' using errcode = '22023', hint = 'Aşama listesi güncel değil; sayfayı yenileyin.';
  end if;
  update public.pipeline_stages s set sort_order = (x.ord * 10)::integer
    from unnest(p_ids) with ordinality as x(id, ord)
   where s.id = x.id and s.organization_id = p_org and s.kind = 'open';
end;
$$;
revoke all on function public.crm_reorder_stages(uuid, uuid[]) from public, anon;
grant execute on function public.crm_reorder_stages(uuid, uuid[]) to authenticated;

-- Paket görünümü (Kanban özeti, zaman çizelgesi): matris açıkken paket dışı ofis doğrudan API ile de çağıramaz
create or replace function public.crm_feature_check(p_org uuid, p_key text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if coalesce((select ps.enforce_feature_matrix from public.platform_settings ps where ps.id), false)
     and not public.org_has_feature_core(p_org, p_key) then
    raise exception 'plan_feature_missing' using errcode = 'P0001', hint = 'Bu özellik paketinizde bulunmuyor.';
  end if;
  return true;
end;
$$;
revoke all on function public.crm_feature_check(uuid, text) from public, anon;
grant execute on function public.crm_feature_check(uuid, text) to authenticated;

-- Aşama başına açık talep sayısı ve tahmini değer; son 90 günün kazanılan / kaybedilen satışları ve kayıp nedenleri.
-- p_mine: yalnız çağırana atanmış talepler ("Bana atananlar").
drop function if exists public.crm_pipeline_summary(uuid);
create or replace function public.crm_pipeline_summary(p_org uuid, p_mine boolean default false)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v jsonb;
begin
  perform public.crm_feature_check(p_org, 'crm.kanban');
  with l as (
    select x.stage_id, x.outcome, x.lost_reason, x.expected_value, x.stage_changed_at
      from public.leads x
     where x.organization_id = p_org and x.deleted_at is null and (not coalesce(p_mine, false) or x.assigned_to = v_uid)
  )
  select jsonb_build_object(
    'stages', coalesce((
      select jsonb_agg(jsonb_build_object('stage', s.id, 'count', coalesce(a.n, 0), 'value', coalesce(a.v, 0)) order by s.sort_order)
        from public.pipeline_stages s
        left join (select l.stage_id, count(*) as n, sum(l.expected_value) as v from l where l.outcome is null and l.stage_id is not null group by l.stage_id) a
          on a.stage_id = s.id
       where s.organization_id = p_org and s.kind = 'open' and s.archived_at is null), '[]'::jsonb),
    'won', (select jsonb_build_object('count', count(*), 'value', coalesce(sum(l.expected_value), 0)) from l
             where l.outcome = 'won' and l.stage_changed_at > now() - interval '90 days'),
    'lost', (select jsonb_build_object('count', count(*), 'value', coalesce(sum(l.expected_value), 0)) from l
              where l.outcome = 'lost' and l.stage_changed_at > now() - interval '90 days'),
    'lost_reasons', coalesce((select jsonb_object_agg(r.lost_reason, r.n) from (
                       select l.lost_reason, count(*) as n from l
                        where l.outcome = 'lost' and l.stage_changed_at > now() - interval '90 days'
                        group by l.lost_reason) r), '{}'::jsonb)
  ) into v;
  return v;
end;
$$;
revoke all on function public.crm_pipeline_summary(uuid, boolean) from public, anon;
grant execute on function public.crm_pipeline_summary(uuid, boolean) to authenticated;

-- Müşteri yolculuğu: talep, aşama, görüşme notu, randevu, seçki olayları (en yeni önce). Gövde metni ekip içi notlardır;
-- yalnız çağıranın görebildiği kayıtlardan gelir.
create or replace function public.crm_customer_timeline(p_customer uuid, p_limit integer default 100)
returns table (at timestamptz, kind text, lead_id uuid, ref_id text, title text, detail jsonb)
language plpgsql
stable
security invoker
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
     where a.kind <> 'status_change'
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
revoke all on function public.crm_customer_timeline(uuid, integer) from public, anon;
grant execute on function public.crm_customer_timeline(uuid, integer) to authenticated;

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('pipeline_stages', 'lead_stage_events') and c.relrowsecurity) <> 2
     or not (exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'leads_stage_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'leads') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'leads_after_stage_change' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'leads') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'a1_pipeline_stage_guard' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'pipeline_stages') and exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'organizations_pipeline_stages' and not t.tgisinternal and t.tgenabled = 'O' and c.relnamespace = 'public'::regnamespace and c.relname = 'organizations'))
     or (select count(*) from public.organizations o where (select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.pipeline_stages where system_key is not null and organization_id = ''' || o.id || '''', false, false, '') columns n text path 'n') x limit 1) <> 8) <> 0
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.leads_stage_guard()')) is distinct from 'fb1c63e582d1ca6d1376c4580c771709'
     or exists (select 1 from public.leads l where l.deleted_at is null and l.stage_id is null
                  and l.status in ('new', 'contacted', 'meeting', 'appointment', 'follow_up'))
     or has_table_privilege('authenticated', 'public.lead_stage_events', 'insert')
     or has_table_privilege('authenticated', 'public.lead_stage_events', 'update')
     or has_function_privilege('authenticated', 'public.seed_pipeline_stages(uuid)', 'execute')
     or has_function_privilege('anon', 'public.crm_move_lead(uuid,uuid,integer,uuid,text,text)', 'execute')
     or exists (select 1 from pg_trigger t where t.tgrelid = to_regclass('public.leads') and not t.tgisinternal and t.tgenabled <> 'O'
                  and t.tgname in ('leads_updated_at', 'leads_stage_guard', 'leads_after_stage_change'))
     or to_regclass('public.leads_board_open_idx') is null or to_regclass('public.leads_outcome_recent_idx') is null then
    raise exception 'KONTROL: tablolar, tetikleyiciler, standart aşamalar, açık talep yerleşimi, fonksiyon gövdesi ya da yetkiler beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

-- Sonuç (Supabase SQL Editor ön analizi yeni tabloyu reddettiği için çalışma anında okunur)
select coalesce((select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.pipeline_stages', false, false, '') columns n text path 'n') x limit 1), 0) as asama_sayisi,
       coalesce((select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.leads where stage_id is not null', false, false, '') columns n text path 'n') x limit 1), 0) as asamali_talep;
