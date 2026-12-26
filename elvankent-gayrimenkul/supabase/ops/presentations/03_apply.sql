-- =============================================================================
-- KARAYS Akıllı Sunum — 3/5 UYGULAMA: supabase/pending/20270301000001_presentations.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı · P3-2 (match_events) canlıda.
-- ESKİ BAĞLANTILARIN GEÇİŞİ TEK YÖNLÜDÜR: düz anahtarlar özetlenir ve silinir (05 geri getirmez; tek dönüş yolu yedektir).
-- Süresiz eski bağlantılara 90 gün verilir. Müşteri, talep, ilan, randevu verisi DEĞİŞMEZ; seçki satırlarında yalnız anahtar,
-- süre ve updated_at değişir. collections ve customers üzerinde kısa kilit alınır; 3 sn içinde alınamazsa hiçbir şey
-- değişmeden durur (sakin saatte tekrar).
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
  if to_regprocedure('public.listing_closed_visible(date,timestamp with time zone)') is not null then
    raise exception 'DUR: listing_fields kurulu — bu dosya onun sunum kuralını eski tanıma döndürür; önce listing_fields/05';
  end if;
  execute 'select public.karay_schema_version()' into surum;
  if surum is null or surum < '20261018000001' then
    raise exception 'DUR: şema sürümü % — en az 20261018000001 gerekir', surum;
  end if;
  if not (to_regclass('public.match_events') is not null and to_regprocedure('public.crm_match_org_ids(boolean)') is not null and to_regclass('public.notifications') is not null and to_regprocedure('public.crm_task_org_ids(boolean)') is not null and to_regprocedure('public.crm_local_date(timestamptz)') is not null and to_regprocedure('public.org_feature_set_core(uuid)') is not null and to_regprocedure('public.org_entitlement_core(uuid)') is not null and to_regprocedure('public.user_org_ids(text)') is not null and to_regprocedure('public.active_org_ids()') is not null and to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamptz,boolean,text,text)') is not null and to_regclass('public.collections') is not null and to_regclass('public.collection_items') is not null and exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.customers') and a.attname = 'anonymized_at' and not a.attisdropped)) then
    raise exception 'DUR: ön koşul eksik — önce match_events (P3-2), tasks_today, customer_management, subscription_entitlements, feature_matrix';
  end if;
end
$koruma$;

-- ---- 20270301000001_presentations ------------------------------------------------
alter table public.collections
  add column if not exists token_hash bytea,
  add column if not exists source text not null default 'manual',
  add column if not exists legacy_grace_until timestamptz,
  add column if not exists first_opened_at timestamptz,
  add column if not exists appt_requests integer not null default 0;
alter table public.collections alter column token drop not null;
alter table public.collections drop constraint if exists collections_source_check;
alter table public.collections add constraint collections_source_check check (source in ('manual', 'match'));
alter table public.collections drop constraint if exists collections_appt_requests_check;
alter table public.collections add constraint collections_appt_requests_check check (appt_requests >= 0);
create unique index if not exists collections_token_hash_uq on public.collections (token_hash);

create table if not exists public.collection_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  collection_id uuid not null references public.collections (id) on delete cascade,
  -- İlan kalıcı silinirse kaydı da silinir (SET NULL, günlük tekillik dizininde sıfır kimlikte çakışma üretirdi)
  property_id uuid references public.properties (id) on delete cascade,
  kind text not null check (kind in ('open', 'view_property', 'like', 'not_interested', 'clear', 'appointment_request')),
  visitor_key bytea not null check (octet_length(visitor_key) = 32),
  event_day date not null,
  created_at timestamptz not null default now()
);
create unique index if not exists collection_events_daily_uq
  on public.collection_events (collection_id, coalesce(property_id, '00000000-0000-0000-0000-000000000000'::uuid), kind, visitor_key, event_day)
  where kind in ('open', 'view_property');
create index if not exists collection_events_collection_idx on public.collection_events (collection_id, created_at desc);
create index if not exists collection_events_org_idx on public.collection_events (organization_id);
create index if not exists collection_events_property_idx on public.collection_events (property_id) where property_id is not null;
create index if not exists collection_events_day_idx on public.collection_events (event_day);

create table if not exists public.collection_feedback (
  collection_id uuid not null references public.collections (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  reaction text not null check (reaction in ('like', 'not_interested')),
  updated_at timestamptz not null default now(),
  primary key (collection_id, property_id)
);
create index if not exists collection_feedback_org_idx on public.collection_feedback (organization_id);
create index if not exists collection_feedback_property_idx on public.collection_feedback (property_id);

create table if not exists public.collection_appointment_requests (
  id uuid primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  collection_id uuid not null references public.collections (id) on delete cascade,
  -- İlan kalıcı silinirse kaydı da silinir (SET NULL, günlük tekillik dizininde sıfır kimlikte çakışma üretirdi)
  property_id uuid references public.properties (id) on delete cascade,
  contact_key bytea not null check (octet_length(contact_key) = 32),
  lead_id uuid references public.leads (id) on delete set null,
  event_day date not null,
  created_at timestamptz not null default now()
);
create unique index if not exists collection_appt_semantic_uq
  on public.collection_appointment_requests (collection_id, coalesce(property_id, '00000000-0000-0000-0000-000000000000'::uuid), contact_key, event_day);
create index if not exists collection_appt_org_idx on public.collection_appointment_requests (organization_id);
create index if not exists collection_appt_property_idx on public.collection_appointment_requests (property_id) where property_id is not null;
create index if not exists collection_appt_lead_idx on public.collection_appointment_requests (lead_id) where lead_id is not null;

-- Hız sınırı sayacı (dakikalık pencere). Kişisel veri yok: kova = sha256(anahtar özeti + ziyaretçi özeti).
create table if not exists public.collection_rate (
  bucket bytea not null,
  window_start timestamptz not null,
  hits integer not null default 1,
  primary key (bucket, window_start)
);
create index if not exists collection_rate_window_idx on public.collection_rate (window_start);

alter table public.collection_events enable row level security;
alter table public.collection_feedback enable row level security;
alter table public.collection_appointment_requests enable row level security;
alter table public.collection_rate enable row level security;
revoke all on public.collection_events, public.collection_feedback, public.collection_appointment_requests, public.collection_rate
  from anon, authenticated;

-- Bildirim türleri: collection_opened, collection_appointment (mevcut türler aynen)
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('task_assigned', 'task_due', 'task_overdue', 'task_reminder', 'lead_assigned', 'appointment_assigned', 'match_new',
                  'collection_opened', 'collection_appointment'));

-- -----------------------------------------------------------------------------
-- (2) Bağlantı tetikleyicisi, eski bağlantıların geçişi ve uyum fonksiyonu: düz anahtar saklanmaz, süresiz bağlantı olmaz
-- -----------------------------------------------------------------------------
-- aa0 / aa1 / aa2 korumalarından SONRA çalışır (ada göre): korumalar istemcinin gönderdiği satırı görür.
-- Oturumsuz çağrı (auth.uid() yok: geçiş, tanımlayıcı fonksiyonlar, service_role) korunan sütunları yazabilir.
create or replace function public.collection_link_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_member boolean := (select auth.uid()) is not null;
begin
  -- Biçim burada denetlenir: tablo kısıtı, token NULL yazıldıktan sonra çalıştığı için zayıf anahtarı yakalayamaz
  if new.token is not null and new.token !~ '^[A-Za-z0-9_-]{32,64}$' then
    raise exception 'invalid_token' using errcode = '22023', hint = 'Sunum bağlantı anahtarı biçimi geçersiz.';
  end if;
  if tg_op = 'INSERT' then
    if new.token is not null then
      new.token_hash := pg_catalog.sha256(pg_catalog.convert_to(new.token, 'UTF8'));
    elsif v_member or new.token_hash is null then
      raise exception 'link_required' using errcode = '23502', hint = 'Sunum bağlantı anahtarı gerekli.';
    end if;
    if v_member then
      new.first_opened_at := null;
      new.appt_requests := 0;
      new.legacy_grace_until := null;
    end if;
    if new.expires_at is null then
      new.expires_at := now() + interval '30 days';
    end if;
    if new.expires_at > now() + interval '180 days 1 hour' then
      raise exception 'invalid_expiry' using errcode = '22023', hint = 'Sunum bağlantısı en fazla 180 gün geçerli olabilir.';
    end if;
  else
    if new.token is not null then
      -- Yeni bağlantı üretimi: eski anahtar aynı ifadede geçersiz olur
      new.token_hash := pg_catalog.sha256(pg_catalog.convert_to(new.token, 'UTF8'));
    elsif v_member then
      new.token_hash := old.token_hash;
    end if;
    if v_member then
      new.first_opened_at := old.first_opened_at;
      new.appt_requests := old.appt_requests;
      new.legacy_grace_until := old.legacy_grace_until;
    end if;
    if new.token is not null then
      -- Yeni anahtar artık eski bağlantı değildir: ek süre sınırı kalkar (yoksa süresi dolan eski seçki bir daha paylaşılamazdı)
      new.legacy_grace_until := null;
    end if;
    if new.expires_at is null then
      new.expires_at := coalesce(old.expires_at, now() + interval '30 days');
    end if;
    if new.expires_at is distinct from old.expires_at and new.expires_at > now() + interval '180 days 1 hour' then
      raise exception 'invalid_expiry' using errcode = '22023', hint = 'Sunum bağlantısı en fazla 180 gün geçerli olabilir.';
    end if;
  end if;
  if new.token_hash is null then
    raise exception 'link_required' using errcode = '23502', hint = 'Sunum bağlantı anahtarı gerekli.';
  end if;
  new.token := null;
  return new;
end;
$$;
revoke all on function public.collection_link_guard() from public, anon, authenticated;
-- Eski bağlantıların geçişi (tetikleyiciden ÖNCE; tek yönlü). Yeniden çalıştırmada satır bulunmaz.
-- BU BLOK BÖLÜNMEZ (fonksiyon → geçiş → tetikleyici → izinler → uyum fonksiyonu arasında boş satır yok): telefon parçalarında
-- hepsi aynı işlemde kalır; arada eski sürüm düz anahtar yazamaz ve bağlantılar bir an bile kapalı kalmaz.
update public.collections
   set token_hash = pg_catalog.sha256(pg_catalog.convert_to(token, 'UTF8')),
       token = null,
       legacy_grace_until = case when expires_at is null then now() + interval '90 days' else legacy_grace_until end,
       expires_at = least(coalesce(expires_at, now() + interval '90 days'), now() + interval '365 days')
 where token is not null;
drop trigger if exists ac_collection_link_guard on public.collections;
create trigger ac_collection_link_guard before insert or update on public.collections
  for each row execute function public.collection_link_guard();
-- Üyeler anahtar özetini okuyamaz: tablo düzeyi SELECT yerine sütun izni (yeni sütun eklenirse buraya da eklenmelidir)
revoke select on public.collections from authenticated;
grant select (id, organization_id, customer_id, title, message, token, expires_at, revoked_at, view_count, last_viewed_at, created_by,
              created_at, updated_at, source, legacy_grace_until, first_opened_at, appt_requests)
  on public.collections to authenticated;
-- Önceki uygulama sürümüyle uyum: ad ve imza aynı; özetle arar, paket / abonelik / süre denetler, SAYAÇ ARTIRMAZ
create or replace function public.get_public_collection(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_col public.collections;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{32,64}$' then
    return jsonb_build_object('status', 'not_found');
  end if;

  select c.* into v_col
    from public.collections c
    join public.organizations o on o.id = c.organization_id and o.status = 'active'
   where c.token_hash = pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8'))
     and c.organization_id in (select public.active_org_ids());

  if v_col.id is null
     or not coalesce((select e.site_open from public.org_entitlement_core(v_col.organization_id) e), false)
     or not exists (select 1 from public.org_feature_set_core(v_col.organization_id) f where f.feature_key = 'crm.collections') then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_col.revoked_at is not null then
    return jsonb_build_object('status', 'revoked', 'organization_id', v_col.organization_id);
  end if;
  if v_col.expires_at is null or v_col.expires_at < now()
     or (v_col.legacy_grace_until is not null and v_col.legacy_grace_until < now()) then
    return jsonb_build_object('status', 'expired', 'organization_id', v_col.organization_id);
  end if;

  return jsonb_build_object(
    'status', 'ok',
    'organization_id', v_col.organization_id,
    'title', v_col.title,
    'message', v_col.message,
    'created_at', v_col.created_at,
    'expires_at', v_col.expires_at,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('property_id', i.property_id, 'note', i.note) order by i.sort_order, i.created_at)
        from public.collection_items i
        join public.properties p on p.id = i.property_id and p.organization_id = v_col.organization_id
       where i.collection_id = v_col.id
         and p.status in ('published', 'sold', 'rented') and p.deleted_at is null
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.get_public_collection(text) from public;
grant execute on function public.get_public_collection(text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- (3) Okuma politikaları: sunumu görebilen (P2-A görünürlük, collections politikaları) olayını da görür
-- -----------------------------------------------------------------------------
drop policy if exists collection_events_read on public.collection_events;
create policy collection_events_read on public.collection_events for select to authenticated
  using (organization_id in (select public.user_org_ids('collections.manage'))
         and exists (select 1 from public.collections c where c.id = collection_id));
drop policy if exists collection_feedback_read on public.collection_feedback;
create policy collection_feedback_read on public.collection_feedback for select to authenticated
  using (organization_id in (select public.user_org_ids('collections.manage'))
         and exists (select 1 from public.collections c where c.id = collection_id));
drop policy if exists collection_appointment_requests_read on public.collection_appointment_requests;
create policy collection_appointment_requests_read on public.collection_appointment_requests for select to authenticated
  using (organization_id in (select public.user_org_ids('collections.manage'))
         and exists (select 1 from public.collections c where c.id = collection_id));
-- visitor_key ve contact_key üyelere kapalı; collection_rate istemciye tümüyle kapalı
grant select (id, organization_id, collection_id, property_id, kind, event_day, created_at) on public.collection_events to authenticated;
grant select on public.collection_feedback to authenticated;
grant select (id, organization_id, collection_id, property_id, lead_id, event_day, created_at)
  on public.collection_appointment_requests to authenticated;

-- Bildirim okuma: önceki kurallar aynen + sunum bildirimi yalnız seçki yönetebilen üyeye
drop policy if exists notifications_read on public.notifications;
create policy notifications_read on public.notifications for select to authenticated
  using (
    user_id = (select auth.uid())
    and organization_id in (select public.member_org_ids())
    and (kind not like 'task\_%' or organization_id in (select public.crm_task_org_ids(false)))
    and (kind <> 'match_new' or organization_id in (select public.crm_match_org_ids(false)))
    and (kind not like 'collection\_%' or organization_id in (select public.user_org_ids('collections.manage')))
  );

-- -----------------------------------------------------------------------------
-- (4) Ortak iç fonksiyonlar (hiçbir role çalıştırma hakkı yok)
-- -----------------------------------------------------------------------------
-- Dakikalık sayaç: true = sınırın içinde
create or replace function public._present_rate(p_bucket bytea, p_limit integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hits integer;
begin
  insert into public.collection_rate (bucket, window_start)
  values (p_bucket, date_trunc('minute', clock_timestamp()))
  on conflict (bucket, window_start) do update set hits = public.collection_rate.hits + 1
  returning hits into v_hits;
  return v_hits <= p_limit;
end;
$$;
revoke all on function public._present_rate(bytea, integer) from public, anon, authenticated, service_role;

-- Anahtarı çözer ve her çağrıda bütün kapıları uygular. status: ok | not_found | revoked | expired | rate_limited | invalid_request.
-- Bulunamayan, biçimi bozuk, askıdaki kurum ve paketi olmayan kurum AYNI yanıtı alır (not_found).
create or replace function public._present_resolve(p_token text, p_visitor bytea, out status text, out col public.collections)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash bytea;
begin
  if p_visitor is null or octet_length(p_visitor) <> 32 then
    status := 'invalid_request';
    return;
  end if;
  if p_token is not null and p_token ~ '^[A-Za-z0-9_-]{32,64}$' then
    v_hash := pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8'));
    select c.* into col from public.collections c where c.token_hash = v_hash;
  end if;
  if col.id is null then
    -- Hatalı anahtar denemesi: ziyaretçi başına dakikada 10
    status := case when public._present_rate(pg_catalog.sha256('\x00'::bytea || p_visitor), 10) then 'not_found' else 'rate_limited' end;
    col := null;
    return;
  end if;
  -- Ziyaretçi başına dakikada 30; ayrıca sunum başına toplam dakikada 300 (ziyaretçi kimliği değiştirilerek aşılamasın)
  if not public._present_rate(pg_catalog.sha256(v_hash || p_visitor), 30)
     or not public._present_rate(pg_catalog.sha256(v_hash || '\x01'::bytea), 300) then
    status := 'rate_limited';
    col := null;
    return;
  end if;
  if not exists (select 1 from public.organizations o where o.id = col.organization_id and o.status = 'active')
     or not coalesce((select e.site_open from public.org_entitlement_core(col.organization_id) e), false)
     or not exists (select 1 from public.org_feature_set_core(col.organization_id) f where f.feature_key = 'crm.collections') then
    status := 'not_found';
    col := null;
    return;
  end if;
  if col.revoked_at is not null then
    status := 'revoked';
    return;
  end if;
  if col.expires_at is null or col.expires_at < now()
     or (col.legacy_grace_until is not null and col.legacy_grace_until < now()) then
    status := 'expired';
    return;
  end if;
  status := 'ok';
end;
$$;
revoke all on function public._present_resolve(text, bytea) from public, anon, authenticated, service_role;

-- İlan bu sunumda VE sunumun kurumunda mı? p_must_be_live: yalnız yayındaki ilan (geri bildirim / randevu).
create or replace function public._present_item_ok(p_collection uuid, p_org uuid, p_property uuid, p_must_be_live boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.collection_items i
      join public.properties p on p.id = i.property_id
     where i.collection_id = p_collection and i.property_id = p_property
       and p.organization_id = p_org and p.deleted_at is null
       and ((p_must_be_live and p.status = 'published') or (not p_must_be_live and p.status in ('published', 'sold', 'rented')))
  );
$$;
revoke all on function public._present_item_ok(uuid, uuid, uuid, boolean) from public, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- (5) Ziyaretçi uçları (yalnız service_role)
-- -----------------------------------------------------------------------------
-- Sunumu okur. OLAY YAZMAZ, SAYAÇ ARTIRMAZ (önizleme / bot güvenli). Yayında olmayan ilanın kimliği ve notu dönmez.
create or replace function public.present_get(p_token text, p_visitor bytea)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_col public.collections;
begin
  select * into r from public._present_resolve(p_token, p_visitor);
  v_col := r.col;
  if r.status in ('revoked', 'expired') then
    return jsonb_build_object('status', r.status, 'organization_id', v_col.organization_id);
  elsif r.status <> 'ok' then
    return jsonb_build_object('status', r.status);
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'organization_id', v_col.organization_id,
    'title', v_col.title,
    'message', v_col.message,
    'created_at', v_col.created_at,
    'expires_at', v_col.expires_at,
    'agent_name', (select nullif(btrim(pr.full_name), '')
                     from public.profiles pr
                     join public.organization_members om on om.user_id = pr.id and om.organization_id = v_col.organization_id and om.status = 'active'
                    where pr.id = v_col.created_by),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'property_id', case when s.state = 'unavailable' then null else i.property_id end,
               'note', case when s.state = 'unavailable' then null else i.note end,
               'state', s.state,
               'reaction', case when s.state = 'unavailable' then null else f.reaction end)
             order by i.sort_order, i.created_at)
        from public.collection_items i
        join public.properties p on p.id = i.property_id and p.organization_id = v_col.organization_id and p.deleted_at is null
        cross join lateral (select case p.status when 'published' then 'active' when 'sold' then 'sold' when 'rented' then 'rented'
                                   else 'unavailable' end as state) s
        left join public.collection_feedback f on f.collection_id = i.collection_id and f.property_id = i.property_id
       where i.collection_id = v_col.id
    ), '[]'::jsonb),
    'removed', (select count(*)
                  from public.collection_items i
                  left join public.properties p on p.id = i.property_id and p.organization_id = v_col.organization_id
                 where i.collection_id = v_col.id and (p.id is null or p.deleted_at is not null))
  );
end;
$$;
revoke all on function public.present_get(text, bytea) from public, anon, authenticated;
grant execute on function public.present_get(text, bytea) to service_role;

-- Gerçek açılış işareti (tarayıcı kodu, sayfa görünür kaldıktan sonra gönderir). Ziyaretçi başına günde bir sayılır.
-- İlk açılışta (sunum başına BİR kez) sorumluya uygulama içi bildirim.
create or replace function public.present_seen(p_token text, p_visitor bytea)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_col public.collections;
  v_event bigint;
  v_first uuid;
  v_user uuid;
begin
  select * into r from public._present_resolve(p_token, p_visitor);
  v_col := r.col;
  if r.status <> 'ok' then
    return jsonb_build_object('status', r.status);
  end if;
  insert into public.collection_events (organization_id, collection_id, kind, visitor_key, event_day)
  values (v_col.organization_id, v_col.id, 'open', p_visitor, public.crm_local_date(now()))
  on conflict do nothing
  returning id into v_event;
  if v_event is null then
    return jsonb_build_object('status', 'ok', 'counted', false);
  end if;
  update public.collections set view_count = view_count + 1, last_viewed_at = now() where id = v_col.id;
  update public.collections set first_opened_at = now() where id = v_col.id and first_opened_at is null returning id into v_first;
  if v_first is not null then
    -- Alıcı: müşterinin güncel sorumlusu (devir sonrası doğru kişi); yoksa sunumu oluşturan. Etkin üye değilse bildirim yok.
    select coalesce(
             (select om.user_id from public.customers cu
                join public.organization_members om on om.organization_id = v_col.organization_id and om.user_id = cu.assigned_to and om.status = 'active'
               where cu.id = v_col.customer_id),
             (select om.user_id from public.organization_members om
               where om.organization_id = v_col.organization_id and om.user_id = v_col.created_by and om.status = 'active'))
      into v_user;
    if v_user is not null then
      insert into public.notifications (organization_id, user_id, kind, entity_id, dedupe_key)
      values (v_col.organization_id, v_user, 'collection_opened', v_col.id, 'collection_first_open:' || v_col.id)
      on conflict (user_id, dedupe_key) do nothing;
    end if;
  end if;
  return jsonb_build_object('status', 'ok', 'counted', true);
end;
$$;
revoke all on function public.present_seen(text, bytea) from public, anon, authenticated;
grant execute on function public.present_seen(text, bytea) to service_role;

-- İlan ayrıntısına bakıldı (ziyaretçi + ilan başına günde bir)
create or replace function public.present_view(p_token text, p_visitor bytea, p_property uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_col public.collections;
begin
  select * into r from public._present_resolve(p_token, p_visitor);
  v_col := r.col;
  if r.status <> 'ok' then
    return jsonb_build_object('status', r.status);
  end if;
  if p_property is null or not public._present_item_ok(v_col.id, v_col.organization_id, p_property, false) then
    return jsonb_build_object('status', 'property_unavailable');
  end if;
  insert into public.collection_events (organization_id, collection_id, property_id, kind, visitor_key, event_day)
  values (v_col.organization_id, v_col.id, p_property, 'view_property', p_visitor, public.crm_local_date(now()))
  on conflict do nothing;
  return jsonb_build_object('status', 'ok');
end;
$$;
revoke all on function public.present_view(text, bytea, uuid) from public, anon, authenticated;
grant execute on function public.present_view(text, bytea, uuid) to service_role;

-- Geri bildirim: like | not_interested | clear. Yalnız yayındaki ilan. Eşleşmeyi DEĞİŞTİRMEZ (danışmana öneri).
create or replace function public.present_feedback(p_token text, p_visitor bytea, p_property uuid, p_reaction text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_col public.collections;
  v_old text;
begin
  select * into r from public._present_resolve(p_token, p_visitor);
  v_col := r.col;
  if r.status <> 'ok' then
    return jsonb_build_object('status', r.status);
  end if;
  if p_reaction is null or p_reaction not in ('like', 'not_interested', 'clear') then
    return jsonb_build_object('status', 'invalid_request');
  end if;
  if p_property is null or not public._present_item_ok(v_col.id, v_col.organization_id, p_property, true) then
    return jsonb_build_object('status', 'property_unavailable');
  end if;
  -- Tepki değişmiyorsa olay yazılmaz (aynı düğmeye yinelenen basış tabloyu büyütmesin)
  perform pg_advisory_xact_lock(hashtextextended('present-fb:' || v_col.id::text || ':' || p_property::text, 0));
  select f.reaction into v_old from public.collection_feedback f where f.collection_id = v_col.id and f.property_id = p_property;
  if coalesce(v_old, 'clear') = p_reaction then
    return jsonb_build_object('status', 'ok', 'reaction', case when p_reaction = 'clear' then null else p_reaction end);
  end if;
  if p_reaction = 'clear' then
    delete from public.collection_feedback where collection_id = v_col.id and property_id = p_property;
  else
    insert into public.collection_feedback (collection_id, property_id, organization_id, reaction)
    values (v_col.id, p_property, v_col.organization_id, p_reaction)
    on conflict (collection_id, property_id) do update set reaction = excluded.reaction, updated_at = now();
  end if;
  insert into public.collection_events (organization_id, collection_id, property_id, kind, visitor_key, event_day)
  values (v_col.organization_id, v_col.id, p_property, p_reaction, p_visitor, public.crm_local_date(now()));
  return jsonb_build_object('status', 'ok', 'reaction', case when p_reaction = 'clear' then null else p_reaction end);
end;
$$;
revoke all on function public.present_feedback(text, bytea, uuid, text) from public, anon, authenticated;
grant execute on function public.present_feedback(text, bytea, uuid, text) to service_role;

-- Randevu isteği. p_request: istemcinin ürettiği istek kimliği (tekrar gönderimde aynı). p_contact: sunucuda hesaplanan
-- HMAC(normalize edilmiş telefon / e-posta). status: ok (duplicate true/false) | already_received | rate_limited |
-- property_unavailable | consent_required | contact_required | invalid_appointment_time | requests_closed (kısıtlı abonelik) |
-- invalid_request | (kapı yanıtları).
create or replace function public.present_request_appointment(
  p_token text, p_visitor bytea, p_request uuid, p_property uuid, p_full_name text, p_phone text, p_email text, p_message text,
  p_appointment_at timestamptz, p_kvkk_consent boolean, p_contact bytea, p_ip_hash text, p_user_agent text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_col public.collections;
  v_day date := public.crm_local_date(now());
  v_existing public.collection_appointment_requests;
  v_lead uuid;
  v_intent public.lead_intent := 'other';
  v_user uuid;
begin
  select * into r from public._present_resolve(p_token, p_visitor);
  v_col := r.col;
  if r.status <> 'ok' then
    return jsonb_build_object('status', r.status);
  end if;
  if p_request is null or p_contact is null or octet_length(p_contact) <> 32 then
    return jsonb_build_object('status', 'invalid_request');
  end if;
  -- Eşzamanlı tekrarlar sıraya girer (sunum başına tek oturum ilerler)
  perform pg_advisory_xact_lock(hashtextextended('present:' || v_col.id::text, 0));
  select * into v_existing from public.collection_appointment_requests a where a.id = p_request;
  if found then
    if v_existing.collection_id = v_col.id then
      return jsonb_build_object('status', 'ok', 'duplicate', true);
    end if;
    return jsonb_build_object('status', 'invalid_request');
  end if;
  if exists (select 1 from public.collection_appointment_requests a
              where a.collection_id = v_col.id
                and coalesce(a.property_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(p_property, '00000000-0000-0000-0000-000000000000'::uuid)
                and a.contact_key = p_contact and a.event_day = v_day) then
    return jsonb_build_object('status', 'already_received');
  end if;
  if (select count(*) from public.collection_appointment_requests a where a.collection_id = v_col.id and a.event_day = v_day) >= 5 then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  if p_property is not null then
    if not public._present_item_ok(v_col.id, v_col.organization_id, p_property, true) then
      return jsonb_build_object('status', 'property_unavailable');
    end if;
    select case p.listing_type when 'rent' then 'rent'::public.lead_intent else 'buy'::public.lead_intent end
      into v_intent from public.properties p where p.id = p_property;
  end if;
  -- Mevcut güvenli akış: KVKK onayı, etkin kurum, iletişim bilgisi, hız sınırı, müşteri eşleştirme
  begin
    v_lead := public.submit_lead(v_col.organization_id, p_full_name, p_phone, p_email, p_message, p_property,
                                 'appointment'::public.lead_source, v_intent,
                                 jsonb_build_object('presentation', true, 'collection_id', v_col.id),
                                 p_appointment_at, p_kvkk_consent, p_ip_hash, p_user_agent);
  exception when sqlstate 'P0001' then
    if sqlerrm in ('consent_required', 'contact_required', 'rate_limited', 'invalid_appointment_time') then
      return jsonb_build_object('status', sqlerrm);
    elsif sqlerrm = 'subscription_restricted' then
      -- Mevcut abonelik kuralı: kısıtlı ofiste herkese açık talep ve randevu formları kapalıdır (burada da aşılmaz)
      return jsonb_build_object('status', 'requests_closed');
    end if;
    raise;
  end;
  insert into public.collection_appointment_requests (id, organization_id, collection_id, property_id, contact_key, lead_id, event_day)
  values (p_request, v_col.organization_id, v_col.id, p_property, p_contact, v_lead, v_day);
  update public.collections set appt_requests = appt_requests + 1 where id = v_col.id;
  insert into public.collection_events (organization_id, collection_id, property_id, kind, visitor_key, event_day)
  values (v_col.organization_id, v_col.id, p_property, 'appointment_request', p_visitor, v_day);
  select coalesce(
           (select om.user_id from public.customers cu
              join public.organization_members om on om.organization_id = v_col.organization_id and om.user_id = cu.assigned_to and om.status = 'active'
             where cu.id = v_col.customer_id),
           (select om.user_id from public.organization_members om
             where om.organization_id = v_col.organization_id and om.user_id = v_col.created_by and om.status = 'active'))
    into v_user;
  if v_user is not null then
    insert into public.notifications (organization_id, user_id, kind, entity_id, dedupe_key)
    values (v_col.organization_id, v_user, 'collection_appointment', v_col.id, 'collection_appt:' || p_request)
    on conflict (user_id, dedupe_key) do nothing;
  end if;
  return jsonb_build_object('status', 'ok', 'duplicate', false);
end;
$$;
revoke all on function public.present_request_appointment(text, bytea, uuid, uuid, text, text, text, text, timestamptz, boolean, bytea, text, text)
  from public, anon, authenticated;
grant execute on function public.present_request_appointment(text, bytea, uuid, uuid, text, text, text, text, timestamptz, boolean, bytea, text, text)
  to service_role;

-- Saklama süresi: olaylar ve randevu isteği tekilleştirme kayıtları (varsayılan 180 gün; en az 30). first_opened_at'e DOKUNMAZ.
create or replace function public.present_purge(p_days integer default 180)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_days integer := greatest(coalesce(p_days, 180), 30);
  v_cut date := public.crm_local_date(now()) - v_days;
  v_events bigint;
  v_requests bigint;
  v_rate bigint;
begin
  delete from public.collection_events where event_day < v_cut;
  get diagnostics v_events = row_count;
  delete from public.collection_appointment_requests where event_day < v_cut;
  get diagnostics v_requests = row_count;
  delete from public.collection_rate where window_start < now() - interval '1 day';
  get diagnostics v_rate = row_count;
  return jsonb_build_object('events', v_events, 'appointment_requests', v_requests, 'rate', v_rate);
end;
$$;
revoke all on function public.present_purge(integer) from public, anon, authenticated;
grant execute on function public.present_purge(integer) to service_role;

-- -----------------------------------------------------------------------------
-- (6) Müşteri anonimleştirme ve devir ile uyum (P2-A fonksiyonları değişmez)
-- -----------------------------------------------------------------------------
-- Anonimleştirme: müşterinin sunumlarına ait olay, geri bildirim, randevu isteği kayıtları ve sunum bildirimleri silinir.
-- Devir: eski sorumlunun OKUNMAMIŞ sunum bildirimleri silinir (artık göremeyeceği kayda bağlantı kalmasın).
create or replace function public._present_customer_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.anonymized_at is not null and old.anonymized_at is null then
    delete from public.collection_events e using public.collections c where c.id = e.collection_id and c.customer_id = new.id;
    delete from public.collection_feedback f using public.collections c where c.id = f.collection_id and c.customer_id = new.id;
    delete from public.collection_appointment_requests a using public.collections c where c.id = a.collection_id and c.customer_id = new.id;
    delete from public.notifications n using public.collections c
     where n.kind in ('collection_opened', 'collection_appointment') and n.entity_id = c.id and c.customer_id = new.id;
  elsif new.assigned_to is distinct from old.assigned_to and old.assigned_to is not null then
    delete from public.notifications n using public.collections c
     where n.kind in ('collection_opened', 'collection_appointment') and n.entity_id = c.id and c.customer_id = new.id
       and n.user_id = old.assigned_to and n.read_at is null;
  end if;
  return null;
end;
$$;
revoke all on function public._present_customer_trg() from public, anon, authenticated, service_role;
drop trigger if exists zz_present_customer on public.customers;
create trigger zz_present_customer after update of anonymized_at, assigned_to on public.customers
  for each row execute function public._present_customer_trg();

notify pgrst, 'reload schema';

-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not ((select count(*) from pg_class c where c.oid in (to_regclass('public.collection_events'), to_regclass('public.collection_feedback'), to_regclass('public.collection_appointment_requests'), to_regclass('public.collection_rate')) and c.relrowsecurity) = 4 and (exists (select 1 from pg_trigger t where not t.tgisinternal and t.tgname = 'ac_collection_link_guard' and t.tgrelid = to_regclass('public.collections') and t.tgenabled = 'O') and exists (select 1 from pg_trigger t where not t.tgisinternal and t.tgname = 'zz_present_customer' and t.tgrelid = to_regclass('public.customers') and t.tgenabled = 'O')) and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public._present_resolve(text,bytea)')) is not distinct from 'ef8252eac04aefd5c3e5841dfd2a4917' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.present_get(text,bytea)')) is not distinct from 'eab02737ce7a2f40201df8730bdc03fa' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text)')) is not distinct from '860a340a60f0a8848fff65eed999d4f6' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.collection_link_guard()')) is not distinct from '32c513f500c9545a4eee888f7ccc3c55' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.get_public_collection(text)')) is not distinct from '8fc2aaa7c81156e9b1a4ba7555fe8b93' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.present_seen(text,bytea)')) is not distinct from 'e43fc88fdd103d2dccfee3bc5d8dc1de' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.present_feedback(text,bytea,uuid,text)')) is not distinct from '653705a6a09a610401bc9dd4491a5261' and (select count(*) from pg_proc p where p.oid in (to_regprocedure('public._present_resolve(text,bytea)'), to_regprocedure('public.present_get(text,bytea)'), to_regprocedure('public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text)'), to_regprocedure('public.get_public_collection(text)'), to_regprocedure('public.present_seen(text,bytea)'), to_regprocedure('public.present_feedback(text,bytea,uuid,text)'), to_regprocedure('public.present_view(text,bytea,uuid)'), to_regprocedure('public.present_purge(integer)'), to_regprocedure('public._present_rate(bytea,integer)'), to_regprocedure('public._present_item_ok(uuid,uuid,uuid,boolean)'), to_regprocedure('public._present_customer_trg()')) and p.prosecdef and p.proconfig @> array['search_path=""'] and pg_get_userbyid(p.proowner) = 'postgres') = 11 and has_function_privilege('service_role', 'public.present_get(text,bytea)', 'execute') and not has_function_privilege('authenticated', 'public.present_get(text,bytea)', 'execute') and not has_function_privilege('anon', 'public.present_get(text,bytea)', 'execute') and has_function_privilege('service_role', 'public.present_seen(text,bytea)', 'execute') and not has_function_privilege('authenticated', 'public.present_seen(text,bytea)', 'execute') and not has_function_privilege('anon', 'public.present_seen(text,bytea)', 'execute') and has_function_privilege('service_role', 'public.present_view(text,bytea,uuid)', 'execute') and not has_function_privilege('authenticated', 'public.present_view(text,bytea,uuid)', 'execute') and not has_function_privilege('anon', 'public.present_view(text,bytea,uuid)', 'execute') and has_function_privilege('service_role', 'public.present_feedback(text,bytea,uuid,text)', 'execute') and not has_function_privilege('authenticated', 'public.present_feedback(text,bytea,uuid,text)', 'execute') and not has_function_privilege('anon', 'public.present_feedback(text,bytea,uuid,text)', 'execute') and has_function_privilege('service_role', 'public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text)', 'execute') and not has_function_privilege('authenticated', 'public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text)', 'execute') and not has_function_privilege('anon', 'public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text)', 'execute') and has_function_privilege('service_role', 'public.present_purge(integer)', 'execute') and not has_function_privilege('authenticated', 'public.present_purge(integer)', 'execute') and not has_function_privilege('anon', 'public.present_purge(integer)', 'execute') and not has_function_privilege('service_role', 'public._present_resolve(text,bytea)', 'execute') and not has_function_privilege('authenticated', 'public._present_resolve(text,bytea)', 'execute') and not has_function_privilege('anon', 'public._present_resolve(text,bytea)', 'execute') and not has_function_privilege('service_role', 'public._present_rate(bytea,integer)', 'execute') and not has_function_privilege('authenticated', 'public._present_rate(bytea,integer)', 'execute') and not has_function_privilege('anon', 'public._present_rate(bytea,integer)', 'execute') and not has_function_privilege('service_role', 'public._present_item_ok(uuid,uuid,uuid,boolean)', 'execute') and not has_function_privilege('authenticated', 'public._present_item_ok(uuid,uuid,uuid,boolean)', 'execute') and not has_function_privilege('anon', 'public._present_item_ok(uuid,uuid,uuid,boolean)', 'execute') and not has_table_privilege('authenticated', 'public.collections', 'select') and has_column_privilege('authenticated', 'public.collections', 'id', 'select') and not has_column_privilege('authenticated', 'public.collections', 'token_hash', 'select') and not has_column_privilege('authenticated', 'public.collection_events', 'visitor_key', 'select') and not has_column_privilege('authenticated', 'public.collection_appointment_requests', 'contact_key', 'select') and has_column_privilege('authenticated', 'public.collection_events', 'kind', 'select') and not has_table_privilege('authenticated', 'public.collection_events', 'insert') and not has_table_privilege('authenticated', 'public.collection_feedback', 'insert') and not has_table_privilege('authenticated', 'public.collection_rate', 'select') and not has_table_privilege('anon', 'public.collection_events', 'select') and has_function_privilege('anon', 'public.get_public_collection(text)', 'execute') and ((select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = to_regclass('public.notifications') and c.conname = 'notifications_kind_check') like '%collection_opened%' and (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = to_regclass('public.notifications') and c.conname = 'notifications_kind_check') like '%collection_appointment%' and (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = to_regclass('public.notifications') and c.conname = 'notifications_kind_check') like '%match_new%' and (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = to_regclass('public.notifications') and c.conname = 'notifications_kind_check') like '%appointment_assigned%')
          and not exists (select 1 from public.collections c where c.token is not null or c.token_hash is null or c.expires_at is null)) then
    raise exception 'KONTROL: tablolar, tetikleyiciler, gövde özetleri, yetkiler ya da anahtar geçişi beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

-- Sonuç: düz anahtarlı bağlantı 0 olmalı (token sütunu her iki durumda da vardır; ön analiz sorun çıkarmaz)
select (select count(*) from public.collections) as secki_sayisi,
       (select count(*) from public.collections where token is not null) as duz_anahtarli_baglanti;
