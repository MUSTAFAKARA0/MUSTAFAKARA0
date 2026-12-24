-- =============================================================================
-- Konum kayıt türleri (supabase/pending/20270616000004_location_places.sql, KY) — 5/5 GERİ DÖNÜŞ
--
-- Tür bilgisi, semt adları ve bildirimler kalkar; mahalle kayıtları ve bağları aynı kalır.
-- Türkiye geneli liste yüklüyse önce onun geri dönüşü çalışır.
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
declare
  adet bigint;
begin
  if to_regclass('public.location_nationwide_log') is not null then
    raise exception 'DUR: önce Türkiye geneli liste geri alınır';
  end if;
  if to_regclass('public.missing_neighborhood_reports') is not null and coalesce(current_setting('karays.bildirimleri_sil', true), '') <> 'evet' then
    execute 'select count(*) from public.missing_neighborhood_reports' into adet;
    if adet > 0 then
      raise exception 'DUR: % eksik mahalle bildirimi silinecek. Önce kopyalayın; sonra aynı oturumda set karays.bildirimleri_sil = ''evet''; yazıp yeniden çalıştırın', adet;
    end if;
  end if;
end
$koruma$;

drop table if exists public.missing_neighborhood_reports;
drop function if exists public.missing_neighborhood_reports_guard();
drop table if exists public.neighborhood_aliases;
alter table public.neighborhoods drop column if exists kind;

commit;

select (select count(*) from public.neighborhoods) as mahalle;
