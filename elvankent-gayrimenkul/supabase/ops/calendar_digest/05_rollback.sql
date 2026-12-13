-- =============================================================================
-- Takvim ve sabah özeti — 5/5 GERİ DÖNÜŞ (20270105000001_calendar_digest.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). Randevu, görev, müşteri ve talep verisi DEĞİŞMEZ; takvim
-- yeni tablo kullanmadığı için etkilenmez. Sabah özeti tercihleri ve gönderim kayıtları silinir; paket satırı kaldırılır.
-- ÖNCE uygulamayı P2-C2 öncesi sürüme döndürün ya da MORNING_DIGEST_ENABLED'ı kapatın.
-- DURUR: kullanıcının AÇIK tercihi varsa (kontrolsüz veri kaybı olmasın). Bilinçli geri dönüş:
--   SQL Editor: dosyanın EN BAŞINA şu satırı ekleyip çalıştırın:  set karay.cd_rollback_force = 'evet';
--   psql:       PGOPTIONS="-c karay.cd_rollback_force=evet" psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
begin
  if coalesce(current_setting('karay.cd_rollback_force', true), '') = 'evet' then
    return;
  end if;
  if to_regclass('public.digest_prefs') is not null and (select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.digest_prefs where morning_digest', false, false, '') columns n text path 'n') x limit 1) > 0 then
    raise exception 'DUR: sabah özetini açmış kullanıcı var — önce kullanıcılara bildirin (README)';
  end if;
end
$koruma$;

drop function if exists public.digest_finish(bigint, text, text, jsonb);
drop function if exists public.digest_compose(bigint);
drop function if exists public.digest_claim(timestamptz, integer);
drop function if exists public.crm_set_morning_digest(uuid, boolean);
drop function if exists public.digest_eligible(uuid, uuid);
drop table if exists public.digest_runs;
drop table if exists public.digest_prefs;
delete from public.plan_features where feature_key = 'notify.morning_digest';
delete from public.feature_catalog where key = 'notify.morning_digest';

notify pgrst, 'reload schema';
commit;
