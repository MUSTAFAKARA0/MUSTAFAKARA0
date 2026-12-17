-- =============================================================================
-- Talep Radar boşluk — 5/5 GERİ DÖNÜŞ (20270517000001_demand_radar_gap.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). Yalnız okuma fonksiyonu kaldırılır; veri yoktur, veri DEĞİŞMEZ.
-- ÖNCE uygulamayı P5-3 öncesi sürüme döndürmek gerekmez: fonksiyon yokken "Karşılanmamış talep" bölümü "güncelleme uygulandığında"
-- kartını gösterir, Talep Radar'ın diğer bölümleri çalışır. demand_radar (P5-1) ya da match_core geri alınacaksa ÖNCE bu dosya.
-- Sonda kendi kontrolü: crm_radar_gap kalmadı.
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

drop function if exists public.crm_radar_gap(uuid, jsonb);

do $kontrol$
begin
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'crm_radar_gap') then
    raise exception 'KONTROL: crm_radar_gap kaldı; işlem geri alınıyor';
  end if;
end
$kontrol$;

notify pgrst, 'reload schema';
commit;
