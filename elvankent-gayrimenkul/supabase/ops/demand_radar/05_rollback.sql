-- =============================================================================
-- Talep Radar — 5/5 GERİ DÖNÜŞ (20270510000001_demand_radar.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). Yalnız okuma fonksiyonları, iki paket satırı ve katalog
-- satırı kaldırılır; müşteri, kriter ve ilan verisi DEĞİŞMEZ.
-- ÖNCE uygulamayı P5 öncesi sürüme döndürün (yeni kod fonksiyon yokken "güncelleme uygulandığında" kartı gösterir).
-- DURUR: bir ofise özel analytics.demand hakkı verilmişse (platform yöneticisinin bilinçli kaydı sessizce silinmesin; katalog
-- satırı silinince yabancı anahtar o hakkı da siler). Önce hakkı platform konsolundan kaldırın.
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
begin
  if to_regclass('public.org_feature_grants') is not null and (select count(*) from public.org_feature_grants where feature_key = 'analytics.demand') > 0 then
    raise exception 'DUR: ofise özel analytics.demand hakkı var — önce platform konsolundan kaldırın (README)';
  end if;
end
$koruma$;

drop function if exists public.crm_radar_trend(uuid, date, date, timestamptz, jsonb);
drop function if exists public.crm_radar(uuid, jsonb);
drop function if exists public._crm_radar_active(uuid, public.listing_type, public.property_category, boolean);
drop function if exists public._crm_radar_filters(jsonb);
drop function if exists public._crm_radar_bands(numeric[], numeric[], uuid[]);
drop function if exists public._crm_radar_items(text, integer[], uuid[]);
drop function if exists public._crm_radar_cell(bigint, bigint);
drop function if exists public._crm_radar_gate(uuid);
delete from public.plan_features where feature_key = 'analytics.demand';
delete from public.feature_catalog where key = 'analytics.demand';

notify pgrst, 'reload schema';
commit;
