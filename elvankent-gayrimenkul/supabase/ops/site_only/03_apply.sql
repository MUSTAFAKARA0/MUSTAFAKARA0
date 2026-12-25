-- =============================================================================
-- "Yalnız site ve ilan" kipi (supabase/pending/20270617000001_site_only.sql, SO) — 3/5 UYGULAMA (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Bir katalog satırı, üç fonksiyon ve dokuz tetikleyici ekler. Hiçbir ofis işaretlenmez, mevcut veri DEĞİŞMEZ.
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
  if not (to_regclass('public.org_feature_grants') is not null and to_regclass('public.feature_catalog') is not null
            and to_regclass('public.search_criteria') is not null and to_regclass('public.tasks') is not null and to_regclass('public.customer_tags') is not null
            and to_regprocedure('public.assert_super_admin()') is not null
            and to_regprocedure('public.log_security_event(uuid,text,uuid,text,text,text,jsonb,text)') is not null) then
    raise exception 'DUR: feature_matrix, customer_management, search_criteria ya da tasks_today uygulanmamış (01''in 3. satırı)';
  end if;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('public_site_only', 'site_only_guard', 'platform_set_site_only')
            and oid is distinct from to_regprocedure('public.public_site_only(uuid)') and oid is distinct from to_regprocedure('public.site_only_guard()')
            and oid is distinct from to_regprocedure('public.platform_set_site_only(uuid,boolean)')) > 0 then
    raise exception 'DUR: farklı imzalı aynı adlı fonksiyon var — elle incele (01''in 5. satırı)';
  end if;
end
$koruma$;

-- ---- 20270617000001_site_only ------------------------------------------------
insert into public.feature_catalog (key, label, kind) values
  ('org.site_only', 'Yalnız site ve ilan', 'marker')
on conflict (key) do nothing;

create or replace function public.public_site_only(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.org_feature_grants g
     where g.organization_id = p_org and g.feature_key = 'org.site_only' and g.enabled
       and (g.expires_at is null or g.expires_at > now()));
$$;

revoke all on function public.public_site_only(uuid) from public;
grant execute on function public.public_site_only(uuid) to anon, authenticated, service_role;

create or replace function public.site_only_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := new.organization_id;
begin
  if tg_table_name in ('property_locations', 'property_events') then
    if tg_table_name = 'property_locations' then
      if nullif(btrim(new.address), '') is null then
        return new;
      end if;
    elsif tg_op = 'UPDATE' then
      -- Ziyaretçi özetini silmek serbesttir; yeni özet yazmak ve olayı başka ilana taşımak denetlenir
      if new.session_hash is null and new.property_id = old.property_id then
        return new;
      end if;
    end if;
    -- Ofis ilandan okunur: istemcinin gönderdiği organization_id sonraki tetikleyicide düzeltilir, burada güvenilmez
    select p.organization_id into v_org from public.properties p where p.id = new.property_id;
  end if;
  -- Açma işlemiyle sıraya girer; işaret kilitten SONRA okunur
  perform 1 from public.organizations o where o.id = v_org for key share;
  if public.public_site_only(v_org) then
    raise exception 'site_only_mode' using errcode = 'P0001',
      hint = case tg_table_name
        when 'property_locations' then 'Bu ofis yalnız site ve ilan kipinde: açık adres notu kaydedilmez.'
        when 'property_events' then 'Bu ofis yalnız site ve ilan kipinde: ilan görüntülenmesi sayılmaz.'
        else 'Bu ofis yalnız site ve ilan kipinde: müşteri, talep, randevu, sunum ve görev kaydı kapalıdır.' end;
  end if;
  return new;
end;
$$;

revoke all on function public.site_only_guard() from public, anon, authenticated;

drop trigger if exists aa0_site_only_guard on public.customers;
create trigger aa0_site_only_guard before insert or update of organization_id on public.customers
  for each row execute function public.site_only_guard();
drop trigger if exists aa0_site_only_guard on public.leads;
create trigger aa0_site_only_guard before insert or update of organization_id on public.leads
  for each row execute function public.site_only_guard();
drop trigger if exists aa0_site_only_guard on public.appointments;
create trigger aa0_site_only_guard before insert or update of organization_id on public.appointments
  for each row execute function public.site_only_guard();
drop trigger if exists aa0_site_only_guard on public.collections;
create trigger aa0_site_only_guard before insert or update of organization_id on public.collections
  for each row execute function public.site_only_guard();
drop trigger if exists aa0_site_only_guard on public.search_criteria;
create trigger aa0_site_only_guard before insert or update of organization_id on public.search_criteria
  for each row execute function public.site_only_guard();
drop trigger if exists aa0_site_only_guard on public.tasks;
create trigger aa0_site_only_guard before insert or update of organization_id on public.tasks
  for each row execute function public.site_only_guard();
drop trigger if exists aa0_site_only_guard on public.customer_tags;
create trigger aa0_site_only_guard before insert or update of organization_id on public.customer_tags
  for each row execute function public.site_only_guard();
drop trigger if exists aa0_site_only_guard on public.property_locations;
create trigger aa0_site_only_guard before insert or update of address, property_id on public.property_locations
  for each row execute function public.site_only_guard();
drop trigger if exists aa0_site_only_guard on public.property_events;
create trigger aa0_site_only_guard before insert or update of session_hash, property_id on public.property_events
  for each row execute function public.site_only_guard();

create or replace function public.platform_set_site_only(p_org uuid, p_enabled boolean)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_counts jsonb;
begin
  perform public.assert_super_admin();
  perform 1 from public.organizations o where o.id = p_org for update;
  if not found or p_enabled is null then
    raise exception 'invalid_organization' using errcode = 'P0001';
  end if;
  if public.public_site_only(p_org) = p_enabled then
    return 'unchanged';
  end if;
  if p_enabled then
    -- Çöp kutusundakiler ve kapanmış kayıtlar da sayılır
    v_counts := jsonb_build_object(
      'customers', (select count(*) from public.customers x where x.organization_id = p_org),
      'leads', (select count(*) from public.leads x where x.organization_id = p_org),
      'appointments', (select count(*) from public.appointments x where x.organization_id = p_org),
      'collections', (select count(*) from public.collections x where x.organization_id = p_org),
      'criteria', (select count(*) from public.search_criteria x where x.organization_id = p_org),
      'tasks', (select count(*) from public.tasks x where x.organization_id = p_org),
      'tags', (select count(*) from public.customer_tags x where x.organization_id = p_org),
      'addresses', (select count(*) from public.property_locations x where x.organization_id = p_org and nullif(btrim(x.address), '') is not null));
    if exists (select 1 from jsonb_each_text(v_counts) c where c.value <> '0') then
      raise exception 'site_only_has_records' using errcode = 'P0001', detail = v_counts::text;
    end if;
    insert into public.org_feature_grants (organization_id, feature_key, enabled, reason, granted_by, granted_at, expires_at)
    values (p_org, 'org.site_only', true, 'Yalnız site ve ilan kipi (konsol)', (select auth.uid()), now(), null)
    on conflict (organization_id, feature_key) do update
      set enabled = excluded.enabled, reason = excluded.reason, granted_by = excluded.granted_by, granted_at = excluded.granted_at, expires_at = null;
  else
    delete from public.org_feature_grants g where g.organization_id = p_org and g.feature_key = 'org.site_only';
  end if;
  perform public.log_security_event(p_org, case when p_enabled then 'organization.site_only_enabled' else 'organization.site_only_disabled' end,
    (select auth.uid()), 'organization', p_org::text, null, '{}'::jsonb, null);
  return 'changed';
end;
$$;

revoke all on function public.platform_set_site_only(uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function public.platform_set_site_only(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not (
    exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.public_site_only(uuid)')
              and p.prosecdef and p.proconfig @> array['search_path=""']
              and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = '0241c0151d29ea2d2780cf61fc19ea8e')
    and exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.site_only_guard()')
              and p.prosecdef and p.proconfig @> array['search_path=""']
              and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = '425620343890af3aedff30badaac7ebc')
    and exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.platform_set_site_only(uuid,boolean)')
              and p.prosecdef and p.proconfig @> array['search_path=""']
              and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = '3e3eeb186a4d29f691005c69b8ba0fe2')
    and has_function_privilege('anon', to_regprocedure('public.public_site_only(uuid)'), 'execute')
    and has_function_privilege('authenticated', to_regprocedure('public.public_site_only(uuid)'), 'execute')
    and not has_function_privilege('anon', to_regprocedure('public.platform_set_site_only(uuid,boolean)'), 'execute')
    and not has_function_privilege('service_role', to_regprocedure('public.platform_set_site_only(uuid,boolean)'), 'execute')
    and has_function_privilege('authenticated', to_regprocedure('public.platform_set_site_only(uuid,boolean)'), 'execute')
    and not has_function_privilege('anon', to_regprocedure('public.site_only_guard()'), 'execute')
    and not has_function_privilege('authenticated', to_regprocedure('public.site_only_guard()'), 'execute')
    and not exists (select 1 from information_schema.routine_privileges where specific_schema = 'public'
                      and routine_name in ('public_site_only', 'site_only_guard', 'platform_set_site_only') and grantee = 'PUBLIC')
    and (select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid
            where not t.tgisinternal and t.tgenabled = 'O' and t.tgname = 'aa0_site_only_guard' and c.relnamespace = 'public'::regnamespace
              and c.relname in ('customers', 'leads', 'appointments', 'collections', 'search_criteria', 'tasks', 'customer_tags', 'property_locations', 'property_events')
              and t.tgfoid = to_regprocedure('public.site_only_guard()')) = 9
    and (select count(*) from public.feature_catalog where key = 'org.site_only' and kind = 'marker') = 1
  ) then
    raise exception 'KONTROL: fonksiyon, yetki, tetikleyici ya da katalog satırı beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
