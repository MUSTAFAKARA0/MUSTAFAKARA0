-- =============================================================================
-- P4-1 · Akıllı Sunum: güvenli bağlantı, ziyaretçi uçları, olaylar ve bildirim (PS)
--
-- Mevcut seçki (collections) altyapısı genişletilir; ikinci bir bağımsız tablo ailesi kurulmaz.
--
-- Bağlantı anahtarı
--   * Veritabanında yalnız token_hash = sha256(anahtar) tutulur. Düz anahtar HİÇBİR tabloda kalmaz: collections.token
--     sütunu yalnız "giriş kapısı"dır — yazılan değer tetikleyicide özete çevrilir ve sütun NULL yazılır.
--   * Süresiz bağlantı yoktur: süre verilmezse 30 gün; 180 günden uzun süre reddedilir (invalid_expiry).
--   * token_hash, first_opened_at, appt_requests, legacy_grace_until üye yazımıyla değiştirilemez (tetikleyici eski değeri korur);
--     token_hash üyelere sütun izniyle OKUNAMAZ.
--
-- Eski bağlantıların geçişi (TEK YÖNLÜ — geri alınmaz)
--   * token_hash = sha256(token), aynı ifadede token = NULL. Süresiz olanlara 90 gün (expires_at = legacy_grace_until).
--   * Süreli eski bağlantılar kendi sürelerine kadar çalışır (en fazla 365 gün: önceki sürümün izin verdiği üst sınır; daha
--     uzun yazılmış süre 365 güne indirilir). Satırların updated_at değeri geçiş anına güncellenir.
--   * get_public_collection(text) adı ve imzası korunur (önceki uygulama sürümü çalışmaya devam etsin); içeride özetle arar,
--     paket / abonelik / süre denetler ve ARTIK SAYAÇ ARTIRMAZ (önizleme ve botlar görüntülenme saymasın).
--
-- Ziyaretçi uçları (yalnız service_role çalıştırır; anon ve authenticated doğrudan ÇAĞIRAMAZ)
--   present_get · present_seen · present_view · present_feedback · present_request_appointment · present_purge
--   Bütün denetimler fonksiyonun İÇİNDEDİR (sunucu kodunun söylediğine güvenilmez): anahtar biçimi ve özeti, iptal, süre,
--   kurum etkin, site açık (askı → kapalı), paket (crm.collections okunur), hız sınırı, ilan sunumda VE aynı kurumda.
--   Yanıtta müşteri adı, telefonu, notu YOKTUR. Yayında olmayan ilanın kimliği ve notu döndürülmez.
--
-- Olaylar
--   * collection_events.event_day: Türkiye takvim günü (crm_local_date), YAZILIRKEN hesaplanır; günlük tekillik düz sütun
--     dizinidir (ifade dizini yok). visitor_key ve contact_key sunucuda hesaplanan HMAC'tir: takma adlı KİŞİSEL VERİ sayılır,
--     üyelere sütun izniyle kapalıdır, present_purge ile 180 günde silinir, müşteri anonimleştirilince silinir.
--   * İlk açılış collections.first_opened_at ile TEKİLDİR (olay temizliği etkilemez); bildirim ayrıca dedupe_key ile korunur.
--   * Randevu isteği: aynı istek kimliği → aynı yanıt; aynı sunum + ilan + kişi + gün → yeni talep yok; günde en fazla 5.
--     Talep mevcut submit_lead akışıyla (KVKK onayı, hız sınırı, müşteri eşleştirme) oluşur. Müşteriye ileti GÖNDERİLMEZ.
--     Kısıtlı abonelikte sunum okunur ve geri bildirim alınır; randevu isteği mevcut kural gereği kapalıdır (requests_closed).
--   * Bildirimde sunum başlığı, mesajı, ziyaretçinin adı / telefonu YOKTUR: yalnız sunum kimliği (metin okunurken RLS ile çözülür).
--
-- Geri alma (supabase/ops/presentations/05_rollback.sql): olay, geri bildirim, randevu isteği ya da sunum bildirimi varsa
-- DURUR. Ziyaretçi uçlarını, olay tablolarını ve bildirim türlerini kaldırır. Anahtar geçişi, bağlantı tetikleyicisi, özetle
-- arayan get_public_collection ve sütun izinleri GERİ ALINMAZ (düz anahtarlar yoktur; tek dönüş yolu yedekten geri yüklemedir).
--
-- GERİ DÖNÜŞ:
--   drop trigger if exists zz_present_customer on public.customers;
--   drop function if exists public._present_customer_trg();
--   drop function if exists public.present_purge(integer);
--   drop function if exists public.present_request_appointment(text, bytea, uuid, uuid, text, text, text, text, timestamptz, boolean, bytea, text, text);
--   drop function if exists public.present_feedback(text, bytea, uuid, text);
--   drop function if exists public.present_view(text, bytea, uuid);
--   drop function if exists public.present_seen(text, bytea);
--   drop function if exists public.present_get(text, bytea);
--   drop function if exists public._present_item_ok(uuid, uuid, uuid, boolean);
--   drop function if exists public._present_resolve(text, bytea);
--   drop function if exists public._present_rate(bytea, integer);
--   drop table if exists public.collection_appointment_requests;
--   drop table if exists public.collection_feedback;
--   drop table if exists public.collection_events;
--   drop table if exists public.collection_rate;
-- =============================================================================

-- -----------------------------------------------------------------------------
-- (1) Sütunlar ve tablolar — tablolar oluşturulur oluşturulmaz kilitli (RLS açık, istemci yazımı yok)
-- -----------------------------------------------------------------------------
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
