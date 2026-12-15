-- P4-1 03 · PARÇA 5/5 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin if not exists (select 1 from pg_proc where proname = 'present_request_appointment' and pronamespace = 'public'::regnamespace) then raise exception 'DUR: önce PARÇA 4 çalıştırılmalı'; end if; end $sira$;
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
