-- =============================================================================
-- Talep Radar — 5/5 GERİ DÖNÜŞ (20270510000001_demand_radar.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). Yalnız okuma fonksiyonları, iki paket satırı ve katalog
-- satırı kaldırılır; müşteri, kriter ve ilan verisi DEĞİŞMEZ.
-- ÖNCE uygulamayı P5 öncesi sürüme döndürün (yeni kod fonksiyon yokken "güncelleme uygulandığında" kartı gösterir).
-- DURUR: bir ofise özel analytics.demand hakkı verilmişse (platform yöneticisinin bilinçli kaydı sessizce silinmesin; katalog
-- satırı silinince yabancı anahtar o hakkı da siler) ya da analytics.demand Profesyonel / Kurumsal dışında bir pakete
-- eklenmişse (yalnız bu migration'ın eklediği iki satır silinir) ya da P5-3 boşluk (crm_radar_gap) hâlâ kuruluysa (önce onun 05'i).
-- Sonda kendi kontrolü: Radar fonksiyonu ve indeks kalmadı.
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
begin
  if to_regclass('public.org_feature_grants') is not null and (select count(*) from public.org_feature_grants where feature_key = 'analytics.demand') > 0 then
    raise exception 'DUR: ofise özel analytics.demand hakkı var — önce platform konsolundan kaldırın (README)';
  end if;
  if exists (select 1 from public.plan_features where feature_key = 'analytics.demand' and plan_id not in ('profesyonel', 'kurumsal')) then
    raise exception 'DUR: analytics.demand başka bir pakette de var — elle inceleyin (README)';
  end if;
  if to_regprocedure('public.crm_radar_gap(uuid,jsonb)') is not null then
    raise exception 'DUR: önce demand_radar_gap geri alınır (P5-3 boşluk bu yardımcıları kullanır; demand_radar_gap/05_rollback.sql)';
  end if;
end
$koruma$;

drop function if exists public.crm_radar_trend(uuid, date, date, timestamptz, jsonb);
drop function if exists public.crm_radar(uuid, jsonb);
drop function if exists public._crm_radar_active(uuid, public.listing_type, public.property_category, boolean);
drop function if exists public._crm_radar_filters(jsonb);
drop function if exists public._crm_radar_partition(jsonb);
drop function if exists public._crm_radar_secondary(jsonb);
drop function if exists public._crm_radar_stats(numeric[], uuid[]);
drop function if exists public._crm_radar_bands(numeric[], numeric[], uuid[]);
drop function if exists public._crm_radar_items(text, integer[], uuid[]);
drop function if exists public._crm_radar_count(bigint);
drop function if exists public._crm_radar_cell(bigint, bigint);
drop function if exists public._crm_radar_gate(uuid);
drop index if exists public.search_criteria_events_org_action_idx;
delete from public.plan_features where feature_key = 'analytics.demand' and plan_id in ('profesyonel', 'kurumsal');
delete from public.feature_catalog where key = 'analytics.demand';

do $kontrol$
begin
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_crm_radar_gate', '_crm_radar_cell', '_crm_radar_count', '_crm_radar_filters', '_crm_radar_bands', '_crm_radar_items', '_crm_radar_stats', '_crm_radar_secondary', '_crm_radar_partition', '_crm_radar_active', 'crm_radar', 'crm_radar_trend'))
     or to_regclass('public.search_criteria_events_org_action_idx') is not null
     or exists (select 1 from public.plan_features where feature_key = 'analytics.demand')
     or exists (select 1 from public.feature_catalog where key = 'analytics.demand') then
    raise exception 'KONTROL: Radar fonksiyonu, indeks ya da paket satırı kaldı; işlem geri alınıyor';
  end if;
end
$kontrol$;

notify pgrst, 'reload schema';
commit;
