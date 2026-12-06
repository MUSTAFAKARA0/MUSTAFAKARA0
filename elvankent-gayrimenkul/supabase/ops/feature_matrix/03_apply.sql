-- =============================================================================
-- Merkezi özellik ve paket yetki matrisi — 3/5 UYGULAMA: supabase/pending/20261208000001_feature_matrix.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Uygulama sonrası iki bayrak da KAPALIDIR (enforce_feature_matrix = false, restricted_edit_lock = false): davranış
-- değişmez; tek fark §7 kota düzeltmesi (çöp kutusundan geri yükleme ilan kotasını aşamaz). Açma ayrı adımdır (README).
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
  if to_regclass('public.plans') is null or to_regclass('public.subscriptions') is null or to_regclass('public.platform_settings') is null
     or to_regclass('public.site_configs') is null or to_regprocedure('public.org_plan(uuid)') is null
     or to_regprocedure('public.member_org_ids()') is null or to_regprocedure('public.is_super_admin()') is null then
    raise exception 'DUR: plans, subscriptions, platform_settings, site_configs, org_plan, member_org_ids ya da is_super_admin yok';
  end if;
  if to_regprocedure('public.org_entitlement_core(uuid)') is null or to_regprocedure('public.quota_lock()') is null then
    raise exception 'DUR: ön koşul eksik — L (subscription_entitlements) ve quota_lock canlıda olmalı';
  end if;
end
$koruma$;

-- ---- 20261208000001_feature_matrix ----------------------------------------------
alter table public.platform_settings
  add column if not exists enforce_feature_matrix boolean not null default false,
  add column if not exists restricted_edit_lock boolean not null default false;

comment on column public.platform_settings.enforce_feature_matrix is
  'P2-0: true ise özellik kümesi plan_features + org_feature_grants matrisinden okunur ve paket koruması çalışır.';
comment on column public.platform_settings.restricted_edit_lock is
  'P2-0: true ise (ve enforce_subscription_policy açıksa) kısıtlı/askıdaki ofiste içerik düzenleme kapanır; izinli işlemler açık.';

-- 2) Tablolar ------------------------------------------------------------------
create table if not exists public.feature_catalog (
  key text primary key check (key ~ '^[a-z][a-z_]*\.[a-z][a-z_]*$' and char_length(key) <= 60),
  label text not null check (char_length(label) between 2 and 120),
  kind text not null default 'plan' check (kind in ('plan', 'marker')),
  created_at timestamptz not null default now()
);

create table if not exists public.plan_features (
  plan_id text not null references public.plans (id) on update cascade on delete cascade,
  feature_key text not null references public.feature_catalog (key) on update cascade on delete cascade,
  created_at timestamptz not null default now(),
  primary key (plan_id, feature_key)
);
create index if not exists plan_features_feature_idx on public.plan_features (feature_key);

create table if not exists public.org_feature_grants (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  feature_key text not null references public.feature_catalog (key) on update cascade on delete cascade,
  enabled boolean not null,
  reason text not null check (char_length(reason) between 3 and 300),
  granted_by uuid references auth.users (id) on delete set null,
  granted_at timestamptz not null default now(),
  expires_at timestamptz,
  primary key (organization_id, feature_key)
);
create index if not exists org_feature_grants_feature_idx on public.org_feature_grants (feature_key);
create index if not exists org_feature_grants_granted_by_idx on public.org_feature_grants (granted_by);

create table if not exists public.release_flags (
  key text primary key check (key ~ '^[a-z][a-z0-9_.]{2,60}$'),
  enabled boolean not null default false,
  description text check (char_length(description) <= 300),
  updated_at timestamptz not null default now()
);

alter table public.feature_catalog enable row level security;
alter table public.plan_features enable row level security;
alter table public.org_feature_grants enable row level security;
alter table public.release_flags enable row level security;

-- Okuma: katalog, matris ve yayın bayrakları oturumlu kullanıcıya (yükseltme önerisi); ofis hakları yalnız üyeye/süper admine.
-- Yazma: istemciye kapalı (tohumlar migration ile; ileride yalnız süper admin fonksiyonu, denetim kayıtlı).
revoke all on public.feature_catalog, public.plan_features, public.org_feature_grants, public.release_flags from anon, authenticated;
grant select on public.feature_catalog, public.plan_features to authenticated;
-- Ofis hakkının gerekçesi ve veren kişi iç bilgidir: üye yalnız anahtar, durum ve bitiş tarihini görür
grant select (organization_id, feature_key, enabled, expires_at) on public.org_feature_grants to authenticated;
grant select (key, enabled) on public.release_flags to authenticated;

drop policy if exists feature_catalog_read on public.feature_catalog;
create policy feature_catalog_read on public.feature_catalog for select to authenticated using (true);
drop policy if exists plan_features_read on public.plan_features;
create policy plan_features_read on public.plan_features for select to authenticated using (true);
drop policy if exists release_flags_read on public.release_flags;
create policy release_flags_read on public.release_flags for select to authenticated using (true);
drop policy if exists org_feature_grants_read on public.org_feature_grants;
create policy org_feature_grants_read on public.org_feature_grants for select to authenticated
  using (organization_id in (select public.member_org_ids()) or (select public.is_super_admin()));

-- 3) Tohumlar (yalnız ekler; var olan satıra dokunmaz) ---------------------------
insert into public.feature_catalog (key, label, kind) values
  ('crm.leads', 'Talep yönetimi', 'plan'),
  ('crm.customers', 'Müşteri kayıtları ve notlar', 'plan'),
  ('crm.appointments', 'Temel randevu yönetimi', 'plan'),
  ('crm.stages_standard', 'Standart satış aşamaları', 'plan'),
  ('crm.requests', 'Yapılandırılmış müşteri talep kriterleri', 'plan'),
  ('crm.stats_basic', 'Temel CRM istatistikleri', 'plan'),
  ('crm.collections', 'Seçki (müşteriye ilan listesi)', 'plan'),
  ('crm.kanban', 'Kanban CRM', 'plan'),
  ('crm.stages_custom', 'Özelleştirilebilir satış aşamaları', 'plan'),
  ('crm.timeline', 'Müşteri zaman çizelgesi', 'plan'),
  ('crm.tasks', 'Görev ve hatırlatma yönetimi', 'plan'),
  ('crm.calendar_advanced', 'Gelişmiş takvim', 'plan'),
  ('analytics.engagement', 'Ziyaretçi etkileşim analitiği', 'plan'),
  ('analytics.conversion', 'Satış dönüşüm analizi', 'plan'),
  ('analytics.agent_performance', 'Gelişmiş danışman performans analizi', 'plan'),
  ('reports.team', 'Gelişmiş ekip ve ofis raporlaması', 'plan'),
  ('export.advanced', 'Gelişmiş operasyonel dışa aktarma', 'plan'),
  ('pdf.brochure', 'PDF broşür', 'plan'),
  ('domain.custom', 'Özel alan adı', 'plan'),
  ('match.core', 'KARAYS Match (P3 sonrası)', 'plan'),
  ('org.demo', 'Demo / sentetik test ofisi (gerçek kişiye e-posta yok)', 'marker')
on conflict (key) do nothing;

-- Paket matrisi (sahip kararı §5). Mevcut haklar korunur: Başlangıç'ın ziyaretçi analitiği (analytics_enabled) sürer;
-- PDF broşür bugünkü gibi Profesyonel ve Kurumsal'da. Seçki (crm.collections) bugünkü gibi CRM'li paketlerde.
insert into public.plan_features (plan_id, feature_key)
select m.plan_id, m.feature_key
  from (values
    ('baslangic', 'crm.leads'), ('baslangic', 'crm.customers'), ('baslangic', 'crm.appointments'),
    ('baslangic', 'crm.stages_standard'), ('baslangic', 'crm.requests'), ('baslangic', 'crm.stats_basic'),
    ('baslangic', 'analytics.engagement'), ('baslangic', 'domain.custom'),
    ('profesyonel', 'crm.leads'), ('profesyonel', 'crm.customers'), ('profesyonel', 'crm.appointments'),
    ('profesyonel', 'crm.stages_standard'), ('profesyonel', 'crm.requests'), ('profesyonel', 'crm.stats_basic'),
    ('profesyonel', 'crm.collections'), ('profesyonel', 'crm.kanban'), ('profesyonel', 'crm.stages_custom'),
    ('profesyonel', 'crm.timeline'), ('profesyonel', 'crm.tasks'), ('profesyonel', 'crm.calendar_advanced'),
    ('profesyonel', 'analytics.engagement'), ('profesyonel', 'analytics.conversion'), ('profesyonel', 'export.advanced'),
    ('profesyonel', 'pdf.brochure'), ('profesyonel', 'domain.custom'), ('profesyonel', 'match.core'),
    ('kurumsal', 'crm.leads'), ('kurumsal', 'crm.customers'), ('kurumsal', 'crm.appointments'),
    ('kurumsal', 'crm.stages_standard'), ('kurumsal', 'crm.requests'), ('kurumsal', 'crm.stats_basic'),
    ('kurumsal', 'crm.collections'), ('kurumsal', 'crm.kanban'), ('kurumsal', 'crm.stages_custom'),
    ('kurumsal', 'crm.timeline'), ('kurumsal', 'crm.tasks'), ('kurumsal', 'crm.calendar_advanced'),
    ('kurumsal', 'analytics.engagement'), ('kurumsal', 'analytics.conversion'), ('kurumsal', 'export.advanced'),
    ('kurumsal', 'pdf.brochure'), ('kurumsal', 'domain.custom'), ('kurumsal', 'match.core'),
    ('kurumsal', 'analytics.agent_performance'), ('kurumsal', 'reports.team')
  ) as m (plan_id, feature_key)
  join public.plans p on p.id = m.plan_id
on conflict (plan_id, feature_key) do nothing;

-- 4) Özellik kümesi (tek doğru kaynak) -------------------------------------------
-- İki küme: OKUNUR (sayfa/menü görünür, veri okunur ve dışa aktarılır; paket düşse ya da abonelik bitse de) ve YAZILIR (yeni kayıt
-- ve düzenleme; yalnız etkin abonelik — trialing/active/past_due — paketinden ya da etkin abonelikle birlikte ofis hakkından).
-- Eski bayrak → anahtar eşlemesi (bugünkü org_plan() sütunları ve site_configs.feature_overrides):
--   crm → crm.customers, crm.appointments, crm.collections · analytics → analytics.engagement · pdf → pdf.brochure ·
--   custom_domain → domain.custom. Talepler (crm.leads) bugün her pakette açık; var olan her kurumda okunur.
create or replace function public.org_feature_set_core(p_org uuid)
returns table (feature_key text, source text, writable boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_matrix boolean;
  v_plan record;
  v_over jsonb;
  v_active text;
  v_last text;
  v_has_active boolean;
  v_write text[] := '{}';
  v_read text[] := '{}';
  v_src text := 'legacy';
  m record;
begin
  if p_org is null or not exists (select 1 from public.organizations o where o.id = p_org) then
    return;
  end if;
  select coalesce(ps.enforce_feature_matrix, false) into v_matrix from public.platform_settings ps where ps.id;
  v_matrix := coalesce(v_matrix, false);
  select s.plan_id into v_active
    from public.subscriptions s
   where s.organization_id = p_org and s.status in ('trialing', 'active', 'past_due')
   order by s.started_at desc nulls last, s.created_at desc
   limit 1;
  v_has_active := v_active is not null;

  if v_matrix then
    v_src := 'plan';
    -- Okuma: son aboneliğin paketi (iptal/süresi bitmiş dahil) — veri görünür kalır, otomatik veri kaybı yok
    select s.plan_id into v_last
      from public.subscriptions s
     where s.organization_id = p_org
     order by (s.status in ('trialing', 'active', 'past_due')) desc, s.started_at desc nulls last, s.created_at desc
     limit 1;
    select coalesce(array_agg(pf.feature_key), '{}') into v_write from public.plan_features pf where pf.plan_id = v_active;
    select coalesce(array_agg(pf.feature_key), '{}') into v_read from public.plan_features pf where pf.plan_id = v_last;
    v_read := array_append(v_read, 'crm.leads');
    -- Eski ofis bayrakları (site_configs.feature_overrides; süper admin, kazanılmış hak): yalnız boolean değer
    select c.feature_overrides into v_over from public.site_configs c where c.organization_id = p_org;
    if v_over is not null and jsonb_typeof(v_over) = 'object' then
      for m in
        select x.legacy, x.key
          from (values ('crm', 'crm.customers'), ('crm', 'crm.appointments'), ('crm', 'crm.collections'),
                       ('analytics', 'analytics.engagement'), ('pdf', 'pdf.brochure'), ('custom_domain', 'domain.custom')) x (legacy, key)
      loop
        if jsonb_typeof(v_over -> m.legacy) = 'boolean' then
          v_write := array_remove(v_write, m.key);
          if (v_over ->> m.legacy)::boolean then
            v_read := array_append(v_read, m.key);
            if v_has_active then
              v_write := array_append(v_write, m.key);
            end if;
          else
            v_read := array_remove(v_read, m.key);
          end if;
        end if;
      end loop;
    end if;
  else
    -- Eski kip: bugünkü org_plan() çıktısı (bayrak kapalıyken davranış birebir aynı; okunur = yazılır)
    v_write := array['crm.leads'];
    select op.crm_enabled, op.analytics_enabled, op.pdf_enabled, op.custom_domain_enabled
      into v_plan
      from public.org_plan(p_org) op
     limit 1;
    if found then
      if coalesce(v_plan.crm_enabled, false) then
        v_write := v_write || array['crm.customers', 'crm.appointments', 'crm.collections'];
      end if;
      if coalesce(v_plan.analytics_enabled, false) then v_write := array_append(v_write, 'analytics.engagement'); end if;
      if coalesce(v_plan.pdf_enabled, false) then v_write := array_append(v_write, 'pdf.brochure'); end if;
      if coalesce(v_plan.custom_domain_enabled, false) then v_write := array_append(v_write, 'domain.custom'); end if;
    end if;
    v_read := v_write;
  end if;

  -- Ofise özel haklar (süresi geçmemiş). Kapatma her iki kümeden düşürür. Paket türü açma: okunur; YAZILIR yalnız etkin abonelikle
  -- (aboneliksiz / süresi bitmiş kurum hak almaz). İşaret türü (org.demo) her zaman geçerlidir.
  return query
    with g as (
      select gr.feature_key, gr.enabled, c.kind
        from public.org_feature_grants gr
        join public.feature_catalog c on c.key = gr.feature_key
       where gr.organization_id = p_org and (gr.expires_at is null or gr.expires_at > now())
    ),
    keys as (
      select k from unnest(v_read) k
      union select k from unnest(v_write) k
      union select g.feature_key from g where g.enabled
    )
    select ks.k,
           case when exists (select 1 from g where g.feature_key = ks.k and g.enabled) then 'grant' else v_src end,
           (ks.k = any (v_write)
              or exists (select 1 from g where g.feature_key = ks.k and g.enabled and (g.kind = 'marker' or v_has_active)))
      from keys ks
     where ks.k in (select c.key from public.feature_catalog c)
       and not exists (select 1 from g where g.feature_key = ks.k and not g.enabled);
end;
$$;

revoke all on function public.org_feature_set_core(uuid) from public, anon, authenticated;
grant execute on function public.org_feature_set_core(uuid) to service_role;

create or replace function public.org_has_feature_core(p_org uuid, p_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_key is not null and exists (select 1 from public.org_feature_set_core(p_org) f where f.feature_key = p_key and f.writable), false);
$$;

revoke all on function public.org_has_feature_core(uuid, text) from public, anon, authenticated;
grant execute on function public.org_has_feature_core(uuid, text) to service_role;

-- Panel / sunucu: kurumun üyesi ya da süper admin okur (başka kurumun kümesi sorulamaz)
create or replace function public.org_feature_set(p_org uuid)
returns table (feature_key text, source text, writable boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_org is null or not ((select public.is_super_admin()) or p_org in (select public.member_org_ids())) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query select f.feature_key, f.source, f.writable from public.org_feature_set_core(p_org) f;
end;
$$;

revoke all on function public.org_feature_set(uuid) from public, anon;
grant execute on function public.org_feature_set(uuid) to authenticated, service_role;

create or replace function public.org_has_feature(p_org uuid, p_key text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_org is null or not ((select public.is_super_admin()) or p_org in (select public.member_org_ids())) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return public.org_has_feature_core(p_org, p_key);
end;
$$;

revoke all on function public.org_has_feature(uuid, text) from public, anon;
grant execute on function public.org_has_feature(uuid, text) to authenticated, service_role;

-- Ortak karar: paket özelliği + abonelik aşaması + ofis durumu. Rol/izin RLS'te (user_org_ids), kota tetikleyicilerde kalır.
-- İşlemler: read (görüntüleme, paket düşse de veri okunur) · allowed (dışa aktarma, kişisel veri silme, yayından kaldırma,
-- yetki iptali: her pakette ve aşamada açık) · create (yeni kayıt) · edit (içerik düzenleme).
-- Dönüş: 'ok' ya da neden kodu. Bilinmeyen işlem/anahtar → ret.
create or replace function public.org_can(p_org uuid, p_key text, p_op text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  e record;
  v_lock boolean;
begin
  if p_op is null or p_op not in ('read', 'allowed', 'create', 'edit') then
    return 'invalid_operation';
  end if;
  if p_org is null or not ((select public.is_super_admin()) or p_org in (select public.member_org_ids())) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_key is null or not exists (select 1 from public.feature_catalog c where c.key = p_key) then
    return 'unknown_feature';
  end if;
  if p_op in ('read', 'allowed') then
    return 'ok';
  end if;
  if not exists (select 1 from public.organizations o where o.id = p_org and o.status = 'active') then
    return 'organization_inactive';
  end if;
  if not public.org_has_feature_core(p_org, p_key) then
    return 'plan_feature_missing';
  end if;
  select * into e from public.org_entitlement_core(p_org);
  if not coalesce(e.can_write, false) then
    if p_op = 'create' then
      return 'subscription_restricted';
    end if;
    select coalesce(ps.restricted_edit_lock, false) into v_lock from public.platform_settings ps where ps.id;
    if coalesce(v_lock, false) then
      return 'subscription_restricted';
    end if;
  end if;
  return 'ok';
end;
$$;

revoke all on function public.org_can(uuid, text, text) from public, anon;
grant execute on function public.org_can(uuid, text, text) to authenticated, service_role;

-- Yayın bayrağı: bilinmeyen anahtar kapalıdır
create or replace function public.release_flag(p_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select r.enabled from public.release_flags r where r.key = p_key), false);
$$;

revoke all on function public.release_flag(text) from public, anon;
grant execute on function public.release_flag(text) to authenticated, service_role;

-- 5) Paket koruması (yeni kayıt) — tetikleyici argümanı özellik anahtarıdır --------
create or replace function public.feature_write_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  v_org := new.organization_id;
  -- Seçki kalemi: kurum HER ZAMAN seçkiden okunur (istemcinin gönderdiği organization_id'ye güvenilmez; crm_tenant_guard ada göre
  -- sonra çalışır). Aynı nedenle P1-C abonelik denetimi (aa0, istemci kurumuyla) burada gerçek kurumla tekrarlanır.
  if tg_table_name = 'collection_items' then
    select c.organization_id into v_org from public.collections c where c.id = new.collection_id;
    if coalesce((select ps.enforce_subscription_policy from public.platform_settings ps where ps.id), false)
       and not coalesce((select e.can_write from public.org_entitlement_core(v_org) e), false) then
      raise exception 'subscription_restricted' using errcode = 'P0001',
        hint = 'Abonelik kısıtlı: yeni kayıt oluşturulamaz. Görüntüleme, dışa aktarma ve silme açıktır.';
    end if;
  end if;
  if not coalesce((select ps.enforce_feature_matrix from public.platform_settings ps where ps.id), false) then
    return new;
  end if;
  if tg_nargs < 1 or not public.org_has_feature_core(v_org, tg_argv[0]) then
    raise exception 'plan_feature_missing' using errcode = 'P0001',
      hint = 'Bu özellik paketinizde bulunmuyor.';
  end if;
  return new;
end;
$$;

revoke all on function public.feature_write_guard() from public, anon, authenticated;

drop trigger if exists aa1_feature_guard on public.appointments;
create trigger aa1_feature_guard before insert on public.appointments
  for each row execute function public.feature_write_guard('crm.appointments');
drop trigger if exists aa1_feature_guard on public.collections;
create trigger aa1_feature_guard before insert on public.collections
  for each row execute function public.feature_write_guard('crm.collections');
drop trigger if exists aa1_feature_guard on public.collection_items;
create trigger aa1_feature_guard before insert on public.collection_items
  for each row execute function public.feature_write_guard('crm.collections');

-- 6) Kısıtlı/askıdaki ofiste içerik düzenleme kilidi --------------------------------
-- Tetikleyici argümanları: değişmesine izin verilen sütunlar. Ek koşullar aşağıda tabloya göre denetlenir.
-- Yalnız oturumlu kullanıcının doğrudan düzenlemesi denetlenir (auth.uid() boşsa sistem/sunucu işi: temizlik, sayaç).
create or replace function public.entitlement_edit_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  e record;
  v_old jsonb;
  v_new jsonb;
  v_generated text[];
begin
  if (select auth.uid()) is null then
    return new;
  end if;
  if not exists (select 1 from public.platform_settings ps
                  where ps.id and coalesce(ps.enforce_subscription_policy, false) and coalesce(ps.restricted_edit_lock, false)) then
    return new;
  end if;
  select * into e from public.org_entitlement_core(new.organization_id);
  if coalesce(e.can_write, false) then
    return new;
  end if;

  -- Üretilen sütunlar (ör. customers.phone_key) BEFORE tetikleyicide henüz hesaplanmamıştır: karşılaştırma dışı
  select coalesce(array_agg(a.attname::text), '{}') into v_generated
    from pg_attribute a where a.attrelid = tg_relid and a.attgenerated <> '' and not a.attisdropped;
  -- Argümansız tetikleyicide (ör. seçki kalemi) TG_ARGV boştur/NULL'dur: hiçbir sütun serbest değildir
  v_old := to_jsonb(old) - coalesce(tg_argv, '{}'::text[]) - v_generated;
  v_new := to_jsonb(new) - coalesce(tg_argv, '{}'::text[]) - v_generated;
  if v_old is distinct from v_new then
    raise exception 'subscription_restricted' using errcode = 'P0001',
      hint = 'Abonelik kısıtlı: içerik düzenlenemez. Yayından kaldırma, silme, dışa aktarma ve kişisel veri silme açıktır.';
  end if;

  -- İzinli sütunlarda yalnız izinli yön (çöp kutusundan geri yükleme L'de, aa0'da reddedilir)
  if tg_table_name = 'properties' then
    if new.status is distinct from old.status and new.status not in ('draft', 'pending', 'archived') then
      raise exception 'subscription_restricted' using errcode = 'P0001',
        hint = 'Abonelik kısıtlı: ilan yalnız yayından kaldırılabilir ya da arşivlenebilir.';
    end if;
  elsif tg_table_name = 'leads' then
    if new.status is distinct from old.status and new.status not in ('closed', 'cancelled') then
      raise exception 'subscription_restricted' using errcode = 'P0001',
        hint = 'Abonelik kısıtlı: talep yalnız kapatılabilir ya da iptal edilebilir.';
    end if;
  elsif tg_table_name = 'appointments' then
    if new.status is distinct from old.status and new.status <> 'cancelled' then
      raise exception 'subscription_restricted' using errcode = 'P0001',
        hint = 'Abonelik kısıtlı: randevu yalnız iptal edilebilir.';
    end if;
  elsif tg_table_name = 'collections' then
    if old.revoked_at is not null and new.revoked_at is null then
      raise exception 'subscription_restricted' using errcode = 'P0001',
        hint = 'Abonelik kısıtlı: iptal edilmiş seçki bağlantısı yeniden açılamaz.';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.entitlement_edit_guard() from public, anon, authenticated;

drop trigger if exists aa2_entitlement_edit_guard on public.properties;
create trigger aa2_entitlement_edit_guard before update on public.properties
  for each row execute function public.entitlement_edit_guard(
    'status', 'status_changed_at', 'deleted_at', 'deleted_by', 'updated_at', 'updated_by');
drop trigger if exists aa2_entitlement_edit_guard on public.customers;
create trigger aa2_entitlement_edit_guard before update on public.customers
  for each row execute function public.entitlement_edit_guard('deleted_at', 'deleted_by', 'updated_at');
drop trigger if exists aa2_entitlement_edit_guard on public.leads;
create trigger aa2_entitlement_edit_guard before update on public.leads
  for each row execute function public.entitlement_edit_guard(
    'status', 'closed_at', 'assigned_to', 'deleted_at', 'deleted_by', 'updated_at');
drop trigger if exists aa2_entitlement_edit_guard on public.appointments;
create trigger aa2_entitlement_edit_guard before update on public.appointments
  for each row execute function public.entitlement_edit_guard('status', 'cancelled_at', 'updated_at');
drop trigger if exists aa2_entitlement_edit_guard on public.collections;
create trigger aa2_entitlement_edit_guard before update on public.collections
  for each row execute function public.entitlement_edit_guard('revoked_at', 'view_count', 'last_viewed_at', 'updated_at');
-- Seçki kalemi: kısıtlıda yalnız silme (kaldırma) açık; sıra/not düzenlemesi kapalı (yeni seçki kurmanın yolu olmasın)
drop trigger if exists aa2_entitlement_edit_guard on public.collection_items;
create trigger aa2_entitlement_edit_guard before update on public.collection_items
  for each row execute function public.entitlement_edit_guard();

-- Talep geçmişi: kısıtlıda elle eklenen not/arama/WhatsApp/e-posta/görüşme kaydı kapalı; durum değişikliği ve sistem satırları
-- (talebi kapatma, silme gibi izinli işlemlerin otomatik kaydı) açık.
create or replace function public.lead_activity_edit_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or new.kind in ('status_change', 'system') then
    return new;
  end if;
  if not exists (select 1 from public.platform_settings ps
                  where ps.id and coalesce(ps.enforce_subscription_policy, false) and coalesce(ps.restricted_edit_lock, false)) then
    return new;
  end if;
  if not coalesce((select e.can_write from public.org_entitlement_core(
       coalesce(new.organization_id, (select l.organization_id from public.leads l where l.id = new.lead_id))) e), false) then
    raise exception 'subscription_restricted' using errcode = 'P0001',
      hint = 'Abonelik kısıtlı: talebe yeni not ya da görüşme kaydı eklenemez.';
  end if;
  return new;
end;
$$;

revoke all on function public.lead_activity_edit_guard() from public, anon, authenticated;

drop trigger if exists aa2_entitlement_edit_guard on public.lead_activities;
create trigger aa2_entitlement_edit_guard before insert on public.lead_activities
  for each row execute function public.lead_activity_edit_guard();

-- 7) Kota düzeltmesi: çöp kutusundan geri yükleme ilan kotasını aşamaz (bayraksız) ----
create or replace function public.quota_restore_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_max integer;
begin
  if old.deleted_at is null or new.deleted_at is not null then
    return new;
  end if;
  -- quota_lock() ile aynı anahtar: eşzamanlı yeni ilan ve geri yükleme aynı sırada sayılır
  perform pg_advisory_xact_lock(hashtextextended('karay.quota:properties:' || new.organization_id::text, 0));
  select op.max_properties into v_max from public.org_plan(new.organization_id) op limit 1;
  if v_max is not null and (
    select count(*) from public.properties p
     where p.organization_id = new.organization_id and p.deleted_at is null and p.id <> new.id
  ) >= v_max then
    raise exception 'plan_limit_properties' using errcode = 'P0001',
      hint = 'Planınızın ilan limitine ulaşıldı: geri yükleme için önce başka bir ilanı silin ya da paketi yükseltin.';
  end if;
  return new;
end;
$$;

revoke all on function public.quota_restore_guard() from public, anon, authenticated;

drop trigger if exists aa3_quota_restore_guard on public.properties;
create trigger aa3_quota_restore_guard before update of deleted_at on public.properties
  for each row execute function public.quota_restore_guard();

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if to_regclass('public.feature_catalog') is null or to_regclass('public.plan_features') is null
     or to_regclass('public.org_feature_grants') is null or to_regclass('public.release_flags') is null
     or (select count(*) from pg_trigger t where t.tgname = 'aa1_feature_guard' and not t.tgisinternal and t.tgenabled = 'O' and t.tgrelid in (select c.oid from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('appointments', 'collections', 'collection_items'))) <> 3
     or (select count(*) from pg_trigger t where t.tgname = 'aa2_entitlement_edit_guard' and not t.tgisinternal and t.tgenabled = 'O' and t.tgrelid in (select c.oid from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('properties', 'customers', 'leads', 'appointments', 'collections', 'collection_items', 'lead_activities'))) <> 7
     or (select count(*) from pg_trigger t where t.tgname = 'aa3_quota_restore_guard' and not t.tgisinternal and t.tgenabled = 'O' and t.tgrelid in (select c.oid from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('properties'))) <> 1
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.org_feature_set_core(uuid)')) is distinct from 'f03d234759c08375501933c27ecb79bb'
     or has_function_privilege('authenticated', 'public.org_feature_set_core(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.org_has_feature_core(uuid,text)', 'execute')
     or has_function_privilege('anon', 'public.org_feature_set(uuid)', 'execute')
     or has_function_privilege('anon', 'public.org_can(uuid,text,text)', 'execute')
     or has_table_privilege('authenticated', 'public.plan_features', 'insert')
     or has_table_privilege('authenticated', 'public.org_feature_grants', 'update')
     or (select count(*) from public.plan_features where plan_id in ('baslangic', 'profesyonel', 'kurumsal')) <> 46 then
    raise exception 'KONTROL: tablolar, tetikleyiciler, fonksiyon gövdesi, yetkiler ya da matris tohumu beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

-- Sonuç: Supabase SQL Editor betiği çalıştırmadan önce tüm ifadeleri denetler; yeni sütun çalışma anında okunur
select 'enforce_feature_matrix' as alan,
       coalesce((select x.n from xmltable('/table/row' passing query_to_xml('select enforce_feature_matrix::text as n from public.platform_settings where id', false, false, '') columns n text path 'n') x limit 1), 'satır yok') as deger;
