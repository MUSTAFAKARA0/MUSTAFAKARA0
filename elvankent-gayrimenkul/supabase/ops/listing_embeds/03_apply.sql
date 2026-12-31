-- =============================================================================
-- İlanın videosu ve sanal turu — 3/5 UYGULAMA: supabase/pending/20270624000001_listing_embeds.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Boş başlayan iki sütun; tablo yeniden yazılmaz, kısa kilit, lock_timeout 3 sn. Var olan ilan değişmez. Tekrar çalıştırılabilir.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 03_apply.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
declare surum text;
begin
  if to_regprocedure('public.karay_schema_version()') is null then
    raise exception 'DUR: karay_schema_version() yok (önceki migration''lar eksik)';
  end if;
  execute 'select public.karay_schema_version()' into surum;
  if surum is null or surum < '20261018000001' then
    raise exception 'DUR: şema sürümü % — en az 20261018000001 gerekir', surum;
  end if;
  if to_regclass('public.properties') is null then
    raise exception 'DUR: önceki migration''lar eksik (01''in 3. satırı)';
  end if;
  if not ((select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('video_ref', 'tour_ref')) = 0 or ((select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('video_ref', 'tour_ref')) = 2 and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('video_ref', 'tour_ref') and data_type = 'text' and is_nullable = 'YES') = 2 and (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.properties') and c.contype = 'c' and c.convalidated and c.conname in ('properties_video_ref_check', 'properties_tour_ref_check')) = 2)) then
    raise exception 'DUR: sütunlar eksik ya da kısıtsız — elle incele (01''in 4. satırı)';
  end if;
end
$koruma$;

-- ---- 20270624000001_listing_embeds ------------------------------------------------
alter table public.properties
  add column if not exists video_ref text constraint properties_video_ref_check check (video_ref ~ '^(youtube:[A-Za-z0-9_-]{11}|vimeo:[0-9]{1,12}(:[0-9a-f]{6,20})?)$'),
  add column if not exists tour_ref text constraint properties_tour_ref_check check (tour_ref ~ '^matterport:[A-Za-z0-9]{11}$');
comment on column public.properties.video_ref is 'İlanın videosu: izinli site ve kimlik (youtube:…, vimeo:…). Adres değildir; gömme adresi uygulamada kurulur.';
comment on column public.properties.tour_ref is 'İlanın sanal turu: izinli site ve kimlik (matterport:…). Adres değildir; gömme adresi uygulamada kurulur.';

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not ((select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('video_ref', 'tour_ref') and data_type = 'text' and is_nullable = 'YES') = 2 and (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.properties') and c.contype = 'c' and c.convalidated and c.conname in ('properties_video_ref_check', 'properties_tour_ref_check')) = 2) then
    raise exception 'KONTROL: iki sütun ya da kısıtları beklenen hâlde değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
