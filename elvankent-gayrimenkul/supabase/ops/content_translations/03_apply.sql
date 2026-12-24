-- =============================================================================
-- Ofis içeriğinin İngilizcesi — 3/5 UYGULAMA: supabase/pending/20270617000001_content_translations.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
--   Supabase SQL Editor: dosyanın TAMAMI tek sorgu olarak Run · psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 03_apply.sql
-- Yalnız yeni nesne ekler. Yabancı anahtarlar içerik tablolarında kısa kilit alır (lock_timeout 3 sn; 55P03 gelirse iz kalmaz).
-- Tekrar çalıştırılabilir. Geri dönüş: 05.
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
  if not (to_regclass('public.properties') is not null and to_regclass('public.posts') is not null and to_regclass('public.pages') is not null and to_regclass('public.region_pages') is not null and to_regprocedure('public.user_org_ids(text)') is not null) then
    raise exception 'DUR: içerik tabloları ya da user_org_ids(text) yok';
  end if;
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.content_translations_before_write()')), 'yok') not in ('yok', 'ead87ee372c25a626170d203a33ca9de')
     or (to_regclass('public.content_translations') is not null and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.content_translations_before_write()')), 'yok') = 'yok') then
    raise exception 'DUR: aynı adlı beklenmeyen nesne var; üzerine yazılmaz';
  end if;
end
$koruma$;

-- ---- 20270617000001_content_translations ----------------------------------------------
create table if not exists public.content_translations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  property_id uuid references public.properties(id) on delete cascade,
  post_id uuid references public.posts(id) on delete cascade,
  page_id uuid references public.pages(id) on delete cascade,
  region_page_id uuid references public.region_pages(id) on delete cascade,
  locale text not null default 'en',
  fields jsonb not null,
  source_hash text,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint content_translations_locale check (locale in ('en')),
  constraint content_translations_one_parent check (num_nonnulls(property_id, post_id, page_id, region_page_id) = 1),
  constraint content_translations_source_hash check (source_hash ~ '^[0-9a-f]{64}$'),
  constraint content_translations_fields check (jsonb_typeof(fields) = 'object' and octet_length(fields::text) <= 300000),
  -- Satır varsa çeviri TAMDIR: uygulama yalnız satırın varlığına bakıp İngilizce sayfayı dizine açar
  constraint content_translations_complete check (
    case
      when property_id is not null then
        char_length(btrim(coalesce(fields ->> 'title', ''))) between 3 and 120
        and char_length(btrim(coalesce(fields ->> 'description', ''))) between 20 and 10000
      when post_id is not null then
        char_length(btrim(coalesce(fields ->> 'title', ''))) between 3 and 140
        and char_length(btrim(coalesce(fields ->> 'body', ''))) between 20 and 50000
        and char_length(coalesce(fields ->> 'excerpt', '')) <= 300
      when page_id is not null then
        char_length(btrim(coalesce(fields ->> 'title', ''))) between 2 and 120
        and char_length(btrim(coalesce(fields ->> 'body', ''))) between 20 and 60000
      else
        char_length(btrim(coalesce(fields ->> 'intro', '') || coalesce(fields ->> 'body', ''))) >= 20
        and char_length(coalesce(fields ->> 'intro', '')) <= 600
        and char_length(coalesce(fields ->> 'body', '')) <= 20000
    end
  ),
  constraint content_translations_property_key unique (property_id, locale),
  constraint content_translations_post_key unique (post_id, locale),
  constraint content_translations_page_key unique (page_id, locale),
  constraint content_translations_region_key unique (region_page_id, locale)
);

create index if not exists content_translations_org_idx on public.content_translations (organization_id);

comment on table public.content_translations is
  'Ofis içeriğinin isteğe bağlı İngilizcesi: ilan, yazı, kurumsal sayfa, bölge. Satır yoksa site Türkçe metni gösterir. Yasal sayfa çevrilmez.';

create or replace function public.content_translations_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_key text;
  v_locked boolean := false;
begin
  -- Ofis istemciden ALINMAZ: içeriğin kendi ofisidir. Yazma yetkisini satır politikası bu değerle denetler.
  if new.property_id is not null then
    select p.organization_id into v_org from public.properties p where p.id = new.property_id;
  elsif new.post_id is not null then
    select p.organization_id into v_org from public.posts p where p.id = new.post_id;
  elsif new.page_id is not null then
    select p.organization_id, p.key into v_org, v_key from public.pages p where p.id = new.page_id;
    if v_key in ('kvkk', 'privacy', 'cookies', 'terms') then
      raise exception 'legal_page_not_translatable' using errcode = 'P0001',
        hint = 'Yasal sayfaların resmî metni Türkçedir; çevirisi kaydedilmez.';
    end if;
  elsif new.region_page_id is not null then
    select r.organization_id into v_org from public.region_pages r where r.id = new.region_page_id;
  end if;
  if v_org is null then
    raise exception 'translation_parent_missing' using errcode = '42501';
  end if;

  -- Kısıtlı abonelikte ilanın kendisi düzenlenemiyorsa çevirisi de düzenlenemez (kural kuruluysa: subscription_entitlements)
  if new.property_id is not null and (select auth.uid()) is not null
     and to_regprocedure('public.entitlement_edit_guard()') is not null and to_regprocedure('public.org_entitlement_core(uuid)') is not null then
    execute 'select exists (select 1 from public.platform_settings ps
                             where ps.id and coalesce(ps.enforce_subscription_policy, false) and coalesce(ps.restricted_edit_lock, false))
                    and not coalesce((select e.can_write from public.org_entitlement_core($1) e), false)'
      into v_locked using v_org;
    if v_locked then
      raise exception 'subscription_restricted' using errcode = 'P0001', hint = 'Abonelik kısıtlı: içerik düzenlenemez.';
    end if;
  end if;

  new.organization_id := v_org;
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

revoke all on function public.content_translations_before_write() from public, anon, authenticated;

drop trigger if exists content_translations_before_write on public.content_translations;
create trigger content_translations_before_write
  before insert or update on public.content_translations
  for each row execute function public.content_translations_before_write();

alter table public.content_translations enable row level security;

-- Okuma: içeriğin kendisini görebilen çevirisini de görür (alt sorguya o tablonun satır politikası uygulanır)
drop policy if exists content_translations_read on public.content_translations;
create policy content_translations_read on public.content_translations
  for select to anon, authenticated
  using (
    (property_id is not null and exists (select 1 from public.properties p where p.id = property_id))
    or (post_id is not null and exists (select 1 from public.posts p where p.id = post_id))
    or (page_id is not null and exists (select 1 from public.pages p where p.id = page_id))
    or (region_page_id is not null and exists (select 1 from public.region_pages r where r.id = region_page_id))
  );

-- Yazma: içeriğin kendisini düzenleme yetkisi (ilan: properties.update, ötekiler: content.manage)
drop policy if exists content_translations_write on public.content_translations;
create policy content_translations_write on public.content_translations
  for all to authenticated
  using (
    (property_id is not null and organization_id in (select public.user_org_ids('properties.update')))
    or (property_id is null and organization_id in (select public.user_org_ids('content.manage')))
  )
  with check (
    (property_id is not null and organization_id in (select public.user_org_ids('properties.update')))
    or (property_id is null and organization_id in (select public.user_org_ids('content.manage')))
  );

revoke all on table public.content_translations from public, anon, authenticated;
grant select (organization_id, property_id, post_id, page_id, region_page_id, locale, fields) on public.content_translations to anon;
grant select, insert, update, delete on table public.content_translations to authenticated;
grant select, insert, update, delete on table public.content_translations to service_role;

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.content_translations_before_write()')), 'yok') <> 'ead87ee372c25a626170d203a33ca9de'
     or not exists (select 1 from pg_class c where c.oid = to_regclass('public.content_translations') and c.relrowsecurity and not has_table_privilege('anon', c.oid, 'insert') and not has_table_privilege('anon', c.oid, 'update') and not has_table_privilege('anon', c.oid, 'delete') and not has_table_privilege('anon', c.oid, 'truncate')
              and not has_column_privilege('anon', c.oid, 'updated_by', 'select') and has_column_privilege('anon', c.oid, 'fields', 'select')
              and has_table_privilege('authenticated', c.oid, 'insert') and not has_table_privilege('authenticated', c.oid, 'truncate'))
     or (select count(*) from pg_policy where polrelid = to_regclass('public.content_translations')) <> 2 then
    raise exception 'KONTROL: tablo, satır güvenliği, yetkiler ya da gövde özeti beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
