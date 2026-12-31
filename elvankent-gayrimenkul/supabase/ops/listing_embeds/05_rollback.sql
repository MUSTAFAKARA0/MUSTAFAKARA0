-- =============================================================================
-- İlanın videosu ve sanal turu — 5/5 GERİ DÖNÜŞ (20270624000001_listing_embeds.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). Video ya da sanal tur yazılmış ilan varsa DURUR: yazılan silinirdi.
-- Yeni uygulama kodu geri alınmaz: sütun yokken panelde alan, sitede bölüm çıkmaz.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
declare n bigint := 0;
begin
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('video_ref', 'tour_ref')) = 2 then
    lock table public.properties in access exclusive mode;
    execute 'select count(*) from public.properties where video_ref is not null or tour_ref is not null' into n;
  end if;
  if n > 0 then
    raise exception 'DUR: % ilanda video ya da sanal tur var; geri dönüşte silinirdi', n;
  end if;
end
$koruma$;

alter table public.properties drop column if exists video_ref, drop column if exists tour_ref;
notify pgrst, 'reload schema';

do $kontrol$
begin
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('video_ref', 'tour_ref')) <> 0 then
    raise exception 'KONTROL: sütun kaldı; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
