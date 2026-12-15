-- =============================================================================
-- KARAYS Akıllı Sunum — 5/5 GERİ DÖNÜŞ (20270301000001_presentations.sql'in ziyaretçi katmanını geri alır)
--
-- VERİ KORUMASI: sunum olayı, geri bildirim, randevu isteği kaydı ya da sunum bildirimi VARSA geri dönüş DURUR (kontrolsüz veri
-- kaybı yok). Boşsa: ziyaretçi uçları, olay tabloları, anonimleştirme tetikleyicisi kaldırılır; bildirim okuma politikası ve
-- bildirim türü kısıtı ÖNCEKİ tanımlarıyla (20270222000001_match_events.sql) birebir geri kurulur.
--
-- GERİ ALINMAYANLAR (bilinçli): anahtar geçişi (token_hash; düz anahtarlar yoktur ve geri yazılamaz), bağlantı tetikleyicisi
-- (ac_collection_link_guard), özetle arayan get_public_collection, üyelerin sütun izinleri ve yeni sütunlar. Böylece geri dönüş
-- bağlantıları kırmaz ve kapatılan açıkları yeniden açmaz. Tam dönüşün tek yolu yedekten geri yüklemedir.
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

-- Önce tetikleyici, SONRA veri denetimi
drop trigger if exists zz_present_customer on public.customers;

do $koruma$
begin
  if to_regclass('public.collection_events') is not null and exists (select 1 from public.collection_events) then
    raise exception 'DUR: sunum olayı var — geri dönüş veri kaybına yol açar';
  end if;
  if to_regclass('public.collection_feedback') is not null and exists (select 1 from public.collection_feedback) then
    raise exception 'DUR: sunum geri bildirimi var — geri dönüş veri kaybına yol açar';
  end if;
  if to_regclass('public.collection_appointment_requests') is not null and exists (select 1 from public.collection_appointment_requests) then
    raise exception 'DUR: sunum randevu isteği kaydı var — geri dönüş veri kaybına yol açar';
  end if;
  if exists (select 1 from public.notifications where kind in ('collection_opened', 'collection_appointment')) then
    raise exception 'DUR: sunum bildirimi var — geri dönüş veri kaybına yol açar';
  end if;
end
$koruma$;

drop function if exists public._present_customer_trg();
drop function if exists public.present_purge(integer);
drop function if exists public.present_request_appointment(text, bytea, uuid, uuid, text, text, text, text, timestamptz, boolean, bytea, text, text);
drop function if exists public.present_feedback(text, bytea, uuid, text);
drop function if exists public.present_view(text, bytea, uuid);
drop function if exists public.present_seen(text, bytea);
drop function if exists public.present_get(text, bytea);
drop function if exists public._present_item_ok(uuid, uuid, uuid, boolean);
drop function if exists public._present_resolve(text, bytea);
drop function if exists public._present_rate(bytea, integer);
drop table if exists public.collection_appointment_requests;
drop table if exists public.collection_feedback;
drop table if exists public.collection_events;
drop table if exists public.collection_rate;

-- Bildirim okuma politikası (20270222000001_match_events.sql) birebir
drop policy if exists notifications_read on public.notifications;
create policy notifications_read on public.notifications for select to authenticated
  using (
    user_id = (select auth.uid())
    and organization_id in (select public.member_org_ids())
    and (kind not like 'task\_%' or organization_id in (select public.crm_task_org_ids(false)))
    and (kind <> 'match_new' or organization_id in (select public.crm_match_org_ids(false)))
  );

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('task_assigned', 'task_due', 'task_overdue', 'task_reminder', 'lead_assigned', 'appointment_assigned', 'match_new'));

notify pgrst, 'reload schema';
commit;
