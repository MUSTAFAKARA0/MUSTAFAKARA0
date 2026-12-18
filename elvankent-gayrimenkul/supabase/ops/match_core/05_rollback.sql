-- =============================================================================
-- KARAYS Match çekirdeği — 5/5 GERİ DÖNÜŞ (20270208000001_match_core.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı. Yalnız okuma fonksiyonları kaldırılır; HİÇBİR VERİ silinmez (P3-1 tablo
-- eklemez). Uygulama fonksiyon yokken eşleştirme bölümlerinde "güncelleme uygulandığında" bilgisini gösterir.
-- DURUR: P5-3 Talep Radar boşluk (crm_radar_gap) kuruluysa — önce demand_radar_gap/05_rollback.sql.
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $boslik$
begin
  if to_regprocedure('public.crm_radar_gap(uuid,jsonb)') is not null then
    raise exception 'DUR: önce demand_radar_gap geri alınır (P5-3 boşluk _crm_match_pairs kullanır; demand_radar_gap/05_rollback.sql)';
  end if;
end
$boslik$;

drop function if exists public.crm_match_for_property(uuid, boolean);
drop function if exists public.crm_match_for_criteria(uuid, boolean);
drop function if exists public._crm_match_gate(uuid);
drop function if exists public._crm_match_pairs(uuid, uuid, uuid);

notify pgrst, 'reload schema';
commit;
