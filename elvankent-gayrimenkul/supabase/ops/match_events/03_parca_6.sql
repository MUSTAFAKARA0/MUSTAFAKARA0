-- P3-2 03 · PARÇA 6/6 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin if not exists (select 1 from pg_proc where proname = 'crm_match_inbox' and pronamespace = 'public'::regnamespace) then raise exception 'DUR: önce PARÇA 5 çalıştırılmalı'; end if; end $sira$;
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
  if not ((select count(*) from pg_class c where c.oid in (to_regclass('public.match_events'), to_regclass('public.match_event_history'), to_regclass('public.match_refresh_failures')) and c.relrowsecurity) = 3 and (select count(*) from pg_trigger t where not t.tgisinternal and t.tgname in ('zz_match_refresh_ins', 'zz_match_refresh_upd', 'zz_match_refresh_del', 'zz_match_customer')) = 9 and ((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public._match_refresh(uuid,uuid[],uuid[])')) is not distinct from 'b34276f0145e324b321df99e3005fbea' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)')) is not distinct from '0bd0ca205b0f259e8dcd5d44b28257d7' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_match_mark(uuid,uuid,text,integer)')) is not distinct from 'a0b566de820830957629b1fd18b97c1f' and (select prosecdef from pg_proc where oid = to_regprocedure('public._match_refresh(uuid,uuid[],uuid[])')) and not (select prosecdef from pg_proc where oid = to_regprocedure('public._crm_match_pairs(uuid,uuid,uuid)')) and (select proconfig from pg_proc where oid = to_regprocedure('public._match_refresh(uuid,uuid[],uuid[])')) = array['search_path=""'] and pg_get_userbyid((select proowner from pg_proc where oid = to_regprocedure('public._match_refresh(uuid,uuid[],uuid[])'))) in ('postgres', 'supabase_admin') and not has_function_privilege('authenticated', 'public._match_refresh_safe(uuid,uuid[],uuid[])', 'execute') and not has_function_privilege('authenticated', 'public._match_criteria_trg()', 'execute') and not has_function_privilege('authenticated', 'public._match_refresh_trg()', 'execute') and not has_function_privilege('authenticated', 'public._match_customer_trg()', 'execute') and (select proconfig from pg_proc where oid = to_regprocedure('public.crm_match_mark(uuid,uuid,text,integer)')) = array['search_path=""']) and (not has_function_privilege('authenticated', 'public._match_refresh(uuid,uuid[],uuid[])', 'execute') and not has_function_privilege('service_role', 'public._match_refresh(uuid,uuid[],uuid[])', 'execute') and not has_function_privilege('anon', 'public._match_refresh(uuid,uuid[],uuid[])', 'execute') and has_function_privilege('authenticated', 'public.crm_match_mark(uuid,uuid,text,integer)', 'execute') and not has_function_privilege('anon', 'public.crm_match_mark(uuid,uuid,text,integer)', 'execute') and has_function_privilege('authenticated', 'public.crm_match_inbox(text,integer)', 'execute') and not has_function_privilege('anon', 'public.crm_match_inbox(text,integer)', 'execute') and not has_table_privilege('authenticated', 'public.match_events', 'insert') and not has_table_privilege('authenticated', 'public.match_events', 'update') and not has_table_privilege('authenticated', 'public.match_refresh_failures', 'select')) and (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = to_regclass('public.notifications') and c.conname = 'notifications_kind_check') like '%match_new%') then
    raise exception 'KONTROL: tablolar, tetikleyiciler, gövde özetleri ya da yetkiler beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;
commit;

-- Sonuç (Supabase SQL Editor ön analizi yeni tabloyu reddettiği için çalışma anında okunur)
select coalesce((select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.match_events', false, false, '') columns n text path 'n') x limit 1), 0) as olay_sayisi,
       (select count(*) from public.properties) as ilan_sayisi;
