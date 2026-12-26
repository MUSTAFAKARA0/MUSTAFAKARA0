-- =============================================================================
-- İlana isteğe bağlı bilgiler ve satılan / kiralanan ilanın siteden kalkması (IA) — 5/5 GERİ DÖNÜŞ (20270620000001_listing_fields.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). Yeni alanlardan biri doluysa ya da elle düzeltilmiş satış / kiralama
-- günü varsa DURUR (sütunla birlikte silinirdi). Kendiliğinden yazılan gün status_changed_at'ten yeniden bulunabildiği için durdurmaz.
-- Geri dönüşten sonra satılmış / kiralanmış ilanlar sitede ve sunumda yeniden süresiz görünür. Üç sunum fonksiyonu eski tanımına birebir döner.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
declare n bigint := 0; g bigint := 0;
begin
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('closed_on', 'energy_class', 'occupancy_permit', 'has_encumbrance', 'toilet_count', 'share_status', 'share_numerator', 'share_denominator', 'crop_info', 'transit_distance_m')) = 10 then
    lock table public.properties in access exclusive mode;
    execute 'select count(*) from public.properties where num_nonnulls(energy_class, occupancy_permit, has_encumbrance, toilet_count, share_status, share_numerator, share_denominator, crop_info, transit_distance_m) > 0' into n;
    execute 'select count(*) from public.properties where closed_on is distinct from (status_changed_at at time zone ''Europe/Istanbul'')::date and closed_on is not null' into g;
  end if;
  if n > 0 then
    raise exception 'DUR: % ilanda yeni bilgi alanları dolu; geri dönüş bu bilgileri silerdi', n;
  end if;
  if g > 0 then
    raise exception 'DUR: % ilanda elle düzeltilmiş satış ya da kiralama tarihi var; geri dönüş bu tarihleri silerdi', g;
  end if;
  if not (coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.get_public_collection(text)')), 'yok') in ('8fc2aaa7c81156e9b1a4ba7555fe8b93', 'a07f6adff590048bacb9b55cb0f1d493') and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public._present_item_ok(uuid,uuid,uuid,boolean)')), 'yok') in ('93517794d050499eba18cf2d94eec669', 'ea484d663bf5a7b1db60ec6bf8ebfb72') and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.present_get(text,bytea)')), 'yok') in ('eab02737ce7a2f40201df8730bdc03fa', 'af52dbbb8f96e84c6c3ad4230669eab6')) then
    raise exception 'DUR: sunum fonksiyonlarının gövdesi incelenen sürüm değil — elle incele';
  end if;
end
$koruma$;

-- Üç sunum fonksiyonu: 20270301000001_presentations.sql tanımı (sütunlardan ve gün kuralından önce)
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

alter policy "properties_public_read" on public.properties using (status in ('published', 'sold', 'rented') and deleted_at is null and organization_id in (select public.active_org_ids()));
drop trigger if exists properties_closed_on on public.properties;
drop trigger if exists properties_closed_on_audit on public.properties;
drop function if exists public.properties_closed_on();
drop function if exists public.properties_closed_on_audit();
drop function if exists public.listing_closed_visible(date, timestamptz);
alter table public.properties drop column if exists closed_on, drop column if exists energy_class, drop column if exists occupancy_permit, drop column if exists has_encumbrance, drop column if exists toilet_count, drop column if exists share_status, drop column if exists share_numerator, drop column if exists share_denominator, drop column if exists crop_info, drop column if exists transit_distance_m;
notify pgrst, 'reload schema';

do $kontrol$
begin
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('closed_on', 'energy_class', 'occupancy_permit', 'has_encumbrance', 'toilet_count', 'share_status', 'share_numerator', 'share_denominator', 'crop_info', 'transit_distance_m')) <> 0 or to_regprocedure('public.listing_closed_visible(date,timestamp with time zone)') is not null
     or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('properties_closed_on', 'properties_closed_on_audit'))
     or exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'properties' and qual like '%listing_closed_visible%')
     or not (coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.get_public_collection(text)')), 'yok') in ('8fc2aaa7c81156e9b1a4ba7555fe8b93') and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public._present_item_ok(uuid,uuid,uuid,boolean)')), 'yok') in ('93517794d050499eba18cf2d94eec669') and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.present_get(text,bytea)')), 'yok') in ('eab02737ce7a2f40201df8730bdc03fa')) or not (coalesce(has_function_privilege('anon', to_regprocedure('public.get_public_collection(text)'), 'execute') and has_function_privilege('service_role', to_regprocedure('public.present_get(text,bytea)'), 'execute') and not has_function_privilege('anon', to_regprocedure('public.present_get(text,bytea)'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.present_get(text,bytea)'), 'execute') and not has_function_privilege('anon', to_regprocedure('public._present_item_ok(uuid,uuid,uuid,boolean)'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public._present_item_ok(uuid,uuid,uuid,boolean)'), 'execute'), false) and (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.get_public_collection(text)'), to_regprocedure('public._present_item_ok(uuid,uuid,uuid,boolean)'), to_regprocedure('public.present_get(text,bytea)')) and p.prosecdef and p.proconfig = array['search_path=""']) = 3) then
    raise exception 'KONTROL: sütun, fonksiyon ya da okuma kuralı kaldı ya da sunum fonksiyonları eski tanımına dönmedi; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
