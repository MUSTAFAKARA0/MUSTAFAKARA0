-- =============================================================================
-- İlana isteğe bağlı bilgiler ve satılan / kiralanan ilanın siteden kalkması (IA) — 5/5 GERİ DÖNÜŞ (20270620000001_listing_fields.sql'i geri alır)
--
-- Kaynak: pending dosyanın "GERİ DÖNÜŞ" başlığı (LR-14 denetler). Yeni alanlardan biri doluysa ya da elle düzeltilmiş satış / kiralama
-- günü varsa DURUR (sütunla birlikte silinirdi). Kendiliğinden yazılan gün status_changed_at'ten yeniden bulunabildiği için durdurmaz.
-- Geri dönüşten sonra satılmış / kiralanmış ilanlar sitede yeniden süresiz görünür.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 05_rollback.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
declare n bigint := 0; g bigint := 0;
begin
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('closed_on', 'energy_class', 'occupancy_permit', 'has_encumbrance', 'toilet_count', 'share_status', 'share_numerator', 'share_denominator', 'crop_info', 'transit_distance_m')) = 10 then
    lock table public.properties in access exclusive mode;
    execute 'select count(*) from public.properties where num_nonnulls(energy_class, occupancy_permit, has_encumbrance, toilet_count, share_status, share_numerator, share_denominator, crop_info, transit_distance_m) > 0' into n;
    execute 'select count(*) from public.properties where closed_on is distinct from (status_changed_at at time zone ''Europe/Istanbul'')::date and closed_on is not null' into g;
  end if;
  if n > 0 then
    raise exception 'DUR: % ilanda yeni bilgi alanları dolu; geri dönüş bu bilgileri silerdi', n;
  end if;
  if g > 0 then
    raise exception 'DUR: % ilanda elle düzeltilmiş satış ya da kiralama tarihi var; geri dönüş bu tarihleri silerdi', g;
  end if;
end
$koruma$;

alter policy "properties_public_read" on public.properties using (status in ('published', 'sold', 'rented') and deleted_at is null and organization_id in (select public.active_org_ids()));
drop trigger if exists properties_closed_on on public.properties;
drop trigger if exists properties_closed_on_audit on public.properties;
drop function if exists public.properties_closed_on();
drop function if exists public.properties_closed_on_audit();
drop function if exists public.listing_closed_visible(date, timestamptz);
alter table public.properties drop column if exists closed_on, drop column if exists energy_class, drop column if exists occupancy_permit, drop column if exists has_encumbrance, drop column if exists toilet_count, drop column if exists share_status, drop column if exists share_numerator, drop column if exists share_denominator, drop column if exists crop_info, drop column if exists transit_distance_m;
notify pgrst, 'reload schema';

do $kontrol$
begin
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('closed_on', 'energy_class', 'occupancy_permit', 'has_encumbrance', 'toilet_count', 'share_status', 'share_numerator', 'share_denominator', 'crop_info', 'transit_distance_m')) <> 0 or to_regprocedure('public.listing_closed_visible(date,timestamp with time zone)') is not null
     or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('properties_closed_on', 'properties_closed_on_audit'))
     or exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'properties' and qual like '%listing_closed_visible%') then
    raise exception 'KONTROL: sütun, fonksiyon ya da okuma kuralı kaldı; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
