-- =============================================================================
-- Merkezi özellik ve paket yetki matrisi — 5/5 GERİ DÖNÜŞ (20261208000001_feature_matrix.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). Önce tetikleyiciler, sonra fonksiyonlar, tablolar ve ayar
-- sütunları kaldırılır. İş verisi DEĞİŞMEZ. Matris açıldıysa (06) önce 07_deactivate.sql ile plans eski sütunları geri alınır.
-- Dikkat: org_feature_grants'ta kayıt varsa betik DURUR (P2-F); dışa aktarıp karay.fm_rollback_force = 'evet' ile geçilir.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
begin
  -- P2-F: ofise özel haklar (org_feature_grants) sessizce silinmez. Önce dışa aktarın:
  --   select * from public.org_feature_grants order by organization_id, feature_key;
  -- Bilinçli geri dönüşte aynı oturumda: set karay.fm_rollback_force = 'evet';
  if coalesce(current_setting('karay.fm_rollback_force', true), '') <> 'evet'
     and to_regclass('public.org_feature_grants') is not null and (select x.n::bigint from xmltable('/table/row' passing query_to_xml('select count(*) as n from public.org_feature_grants', false, false, '') columns n text path 'n') x limit 1) > 0 then
    raise exception 'DUR: ofise özel paket hakkı (org_feature_grants) kaydı var — önce dışa aktarın (README)';
  end if;
  -- Matris açıksa (06 uygulandıysa) önce 07: aksi halde Başlangıç'ın plans.crm_enabled = true değeri eski kipte seçki hakkı verir
  if to_regclass('public.plan_features') is not null then
    if coalesce((select x.n from xmltable('/table/row' passing query_to_xml('select enforce_feature_matrix::text as n from public.platform_settings where id', false, false, '') columns n text path 'n') x limit 1), 'false') = 'true'
       or exists (select 1 from public.plans where id = 'baslangic' and crm_enabled) then
      raise exception 'DUR: matris açık ya da Başlangıç CRM sütunu açık — önce 07_deactivate.sql';
    end if;
  end if;
end
$koruma$;

drop trigger if exists aa3_quota_restore_guard on public.properties;
drop trigger if exists aa2_entitlement_edit_guard on public.properties;
drop trigger if exists aa2_entitlement_edit_guard on public.customers;
drop trigger if exists aa2_entitlement_edit_guard on public.leads;
drop trigger if exists aa2_entitlement_edit_guard on public.appointments;
drop trigger if exists aa2_entitlement_edit_guard on public.collections;
drop trigger if exists aa2_entitlement_edit_guard on public.collection_items;
drop trigger if exists aa2_entitlement_edit_guard on public.lead_activities;
drop trigger if exists aa1_feature_guard on public.appointments;
drop trigger if exists aa1_feature_guard on public.collections;
drop trigger if exists aa1_feature_guard on public.collection_items;
drop function if exists public.quota_restore_guard();
drop function if exists public.lead_activity_edit_guard();
drop function if exists public.entitlement_edit_guard();
drop function if exists public.feature_write_guard();
drop function if exists public.release_flag(text);
drop function if exists public.org_can(uuid, text, text);
drop function if exists public.org_has_feature(uuid, text);
drop function if exists public.org_has_feature_core(uuid, text);
drop function if exists public.org_feature_set(uuid);
drop function if exists public.org_feature_set_core(uuid);
drop table if exists public.release_flags;
drop table if exists public.org_feature_grants;
drop table if exists public.plan_features;
drop table if exists public.feature_catalog;
alter table public.platform_settings drop column if exists restricted_edit_lock;
alter table public.platform_settings drop column if exists enforce_feature_matrix;

notify pgrst, 'reload schema';
commit;
