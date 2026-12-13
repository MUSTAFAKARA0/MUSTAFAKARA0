-- P3-2 03 · PARÇA 6/6 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin if not exists (select 1 from pg_proc where proname = 'crm_match_mark' and pronamespace = 'public'::regnamespace) then raise exception 'DUR: önce PARÇA 5 çalıştırılmalı'; end if; end $sira$;
-- -----------------------------------------------------------------------------
-- (6) Okuma: eşleşme kutusu ve Bugün sayısı (çağıranın yetkisiyle — RLS)
-- -----------------------------------------------------------------------------
-- p_tab: new | forwarded | dismissed | stale. "Canlı" = olay etkin VE kriter şu an etkin ve süresi dolmamış VE ilan yayında.
-- Pasif sekmesi canlı olmayan her şeyi gösterir. Müşteri adı yalnız çağıranın görebildiği müşteri için döner.
create or replace function public.crm_match_inbox(p_tab text default 'new', p_limit integer default 100)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  -- Sayımlar tek taramada (süzgeçli toplam); liste ayrı sorguda önce süzülür ve sınırlanır, ilan / müşteri bilgisi sonra eklenir
  with base as not materialized (
    select me.id, me.criteria_id, me.property_id, me.status, me.state, me.status_at, me.version, me.price_at_match,
           me.currency_at_match, me.first_matched_at, me.reappeared_at, me.stale_at, c.customer_id,
           (me.state = 'active' and c.status = 'active'
              and (c.valid_until is null or c.valid_until >= public.crm_local_date(now()))
              and p.status = 'published' and p.deleted_at is null) as live
      from public.match_events me
      join public.search_criteria c on c.id = me.criteria_id
      join public.properties p on p.id = me.property_id
  ),
  page as (
    select b.* from base b
     where case coalesce(p_tab, 'new') when 'stale' then not b.live else b.live and b.status = coalesce(p_tab, 'new') end
     order by coalesce(b.reappeared_at, b.first_matched_at) desc, b.id
     limit least(greatest(coalesce(p_limit, 100), 1), 200)
  )
  select jsonb_build_object(
    'counts', (select jsonb_build_object(
                 'new', count(*) filter (where b.live and b.status = 'new'),
                 'forwarded', count(*) filter (where b.live and b.status = 'forwarded'),
                 'dismissed', count(*) filter (where b.live and b.status = 'dismissed'),
                 'stale', count(*) filter (where not b.live)) from base b),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', g.id, 'criteria_id', g.criteria_id, 'property_id', g.property_id, 'customer_id', g.customer_id,
               'customer_name', cu.full_name, 'reference_no', p.reference_no, 'property_title', p.title,
               'price', p.price, 'currency', p.currency::text, 'price_at_match', g.price_at_match, 'currency_at_match', g.currency_at_match,
               'state', g.state, 'live', g.live, 'status', g.status, 'status_at', g.status_at, 'version', g.version,
               'first_matched_at', g.first_matched_at, 'reappeared_at', g.reappeared_at, 'stale_at', g.stale_at)
             order by coalesce(g.reappeared_at, g.first_matched_at) desc, g.id)
        from page g
        join public.customers cu on cu.id = g.customer_id
        join public.properties p on p.id = g.property_id), '[]'::jsonb));
$$;
revoke all on function public.crm_match_inbox(text, integer) from public, anon;
grant execute on function public.crm_match_inbox(text, integer) to authenticated;

-- Bugün kartı: çağıranın göreceği canlı "yeni" eşleşme sayısı (danışman: kendi müşterileri; own_pool / all kurallarıyla)
create or replace function public.crm_match_new_count()
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)::int
    from public.match_events me
    join public.search_criteria c on c.id = me.criteria_id
    join public.properties p on p.id = me.property_id
   where me.state = 'active' and me.status = 'new'
     and c.status = 'active' and (c.valid_until is null or c.valid_until >= public.crm_local_date(now()))
     and p.status = 'published' and p.deleted_at is null;
$$;
revoke all on function public.crm_match_new_count() from public, anon;
grant execute on function public.crm_match_new_count() to authenticated;

notify pgrst, 'reload schema';


do $kontrol$
begin
  if not ((select count(*) from pg_class c where c.oid in (to_regclass('public.match_events'), to_regclass('public.match_event_history'), to_regclass('public.match_refresh_failures')) and c.relrowsecurity) = 3 and (select count(*) from pg_trigger t where not t.tgisinternal and t.tgname in ('zz_match_refresh_ins', 'zz_match_refresh_upd', 'zz_match_refresh_del', 'zz_match_customer')) = 9 and ((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public._match_refresh(uuid,uuid[],uuid[])')) is not distinct from '527ba753fbd3c1ee7884aaf60f830f33' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)')) is not distinct from '0bd0ca205b0f259e8dcd5d44b28257d7' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_match_mark(uuid,uuid,text,integer)')) is not distinct from 'a0b566de820830957629b1fd18b97c1f' and (select prosecdef from pg_proc where oid = to_regprocedure('public._match_refresh(uuid,uuid[],uuid[])')) and not (select prosecdef from pg_proc where oid = to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)')) and (select proconfig from pg_proc where oid = to_regprocedure('public._match_refresh(uuid,uuid[],uuid[])')) = array['search_path=""'] and pg_get_userbyid((select proowner from pg_proc where oid = to_regprocedure('public._match_refresh(uuid,uuid[],uuid[])'))) in ('postgres', 'supabase_admin') and not has_function_privilege('authenticated', 'public._match_refresh_safe(uuid,uuid[],uuid[])', 'execute') and not has_function_privilege('authenticated', 'public._match_criteria_trg()', 'execute') and (select proconfig from pg_proc where oid = to_regprocedure('public.crm_match_mark(uuid,uuid,text,integer)')) = array['search_path=""']) and (not has_function_privilege('authenticated', 'public._match_refresh(uuid,uuid[],uuid[])', 'execute') and not has_function_privilege('service_role', 'public._match_refresh(uuid,uuid[],uuid[])', 'execute') and not has_function_privilege('anon', 'public._match_refresh(uuid,uuid[],uuid[])', 'execute') and has_function_privilege('authenticated', 'public.crm_match_mark(uuid,uuid,text,integer)', 'execute') and not has_function_privilege('anon', 'public.crm_match_mark(uuid,uuid,text,integer)', 'execute') and has_function_privilege('authenticated', 'public.crm_match_inbox(text,integer)', 'execute') and not has_function_privilege('anon', 'public.crm_match_inbox(text,integer)', 'execute') and not has_table_privilege('authenticated', 'public.match_events', 'insert') and not has_table_privilege('authenticated', 'public.match_events', 'update') and not has_table_privilege('authenticated', 'public.match_refresh_failures', 'select')) and (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = to_regclass('public.notifications') and c.conname = 'notifications_kind_check') like '%match_new%') then
    raise exception 'KONTROL: tablolar, tetikleyiciler, gövde özetleri ya da yetkiler beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;
commit;

-- Sonuç (Supabase SQL Editor ön analizi yeni tabloyu reddettiği için çalışma anında okunur)
select coalesce((select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.match_events', false, false, '') columns n text path 'n') x limit 1), 0) as olay_sayisi,
       (select count(*) from public.properties) as ilan_sayisi;
