-- =============================================================================
-- Talep Radar listesi — 5/5 GERİ DÖNÜŞ (20270626000001_demand_radar_list.sql'i geri alır)
--
-- Yalnız okuma fonksiyonu kaldırılır; veri yoktur, veri DEĞİŞMEZ. Uygulamayı geri almak gerekmez: fonksiyon yokken Talep Radar
-- sayıları bağlantısız görünür (eski davranış) ve liste sayfası "güncelleme uygulandığında açılacak" der.
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

drop function if exists public.crm_radar_customers(uuid, jsonb, text, date, date, integer, integer);

do $kontrol$
begin
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'crm_radar_customers') then
    raise exception 'KONTROL: crm_radar_customers kaldı; işlem geri alınıyor';
  end if;
end
$kontrol$;

notify pgrst, 'reload schema';
commit;
