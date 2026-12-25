-- =============================================================================
-- İlana isteğe bağlı bilgiler ve satılan / kiralanan ilanın siteden kalkması (IA)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya uygulanmaz. Yayına sahibin yazılı onayı ve
-- supabase/ops/listing_fields/ betikleriyle alınır. Öteki bekleyen paketlere dayanmaz.
--
-- 1) İSTEĞE BAĞLI BİLGİLER: enerji kimlik sınıfı, iskân durumu, ipotek ya da haciz (var / yok), tuvalet sayısı, arazide hisse ve ekili /
--    dikili ürün, durağa yaklaşık mesafe. Hepsi boş başlar; var olan ilan değişmez. Boş alan sitede satır olmaz.
--    Pay ve payda otomatik kayıtta ayrı ayrı yazılabildiği için burada karşılaştırılmaz; tutarsız çift sitede gösterilmez.
-- 2) SATIŞ / KİRALAMA GÜNÜ (closed_on): "Satıldı" ya da "Kiralandı" yapılınca o günün Türkiye tarihi yazılır, yeniden yayına alınınca ya
--    da arşivlenince silinir (işlem kaydında kalır). Yayın yetkisi olan düzeltebilir: gelecek bir gün ve ilanın oluşturulduğu günden
--    öncesi olamaz. Her düzeltme işlem kaydına eski ve yeni günüyle yazılır.
-- 3) SİTEDEN KALKMA: ilan, satış gününden sonraki 3. günün sonuna (23.59, Türkiye) kadar görünür. Pazartesi satılan perşembe günü boyunca
--    görünür, cuma 00.00'da kalkar. Kural okuma koşuludur (properties_public_read → listing_closed_visible); zamanlanmış iş yoktur. Fotoğraf
--    ve özellik satırlarının okuma kuralları ilana bağlı olduğundan onlar da kapanır. Ofisin kendi üyeleri ilanı görmeye devam eder.
--    Uygulamadaki karşılığı: src/modules/properties/closed-day.ts. Bu paketten önce satılmış ilanda gün, durumun değiştiği andır
--    (status_changed_at); o da yoksa ilan siteden kalkmış sayılır. Var olan satırlara YAZILMAZ.
--
-- Tekrar çalıştırılabilir.
--
-- GERİ DÖNÜŞ: (05_rollback.sql; yeni alanlardan biri doluysa ya da düzeltilmiş satış günü varsa DURUR)
--   alter policy "properties_public_read" on public.properties using (status in ('published', 'sold', 'rented') and deleted_at is null and organization_id in (select public.active_org_ids()));
--   drop trigger if exists properties_closed_on on public.properties;
--   drop trigger if exists properties_closed_on_audit on public.properties;
--   drop function if exists public.properties_closed_on();
--   drop function if exists public.properties_closed_on_audit();
--   drop function if exists public.listing_closed_visible(date, timestamptz);
--   alter table public.properties drop column if exists closed_on, drop column if exists energy_class, drop column if exists occupancy_permit, drop column if exists has_encumbrance, drop column if exists toilet_count, drop column if exists share_status, drop column if exists share_numerator, drop column if exists share_denominator, drop column if exists crop_info, drop column if exists transit_distance_m;
-- =============================================================================

alter table public.properties
  add column if not exists closed_on date,
  add column if not exists energy_class text constraint properties_energy_class_check check (energy_class in ('A', 'B', 'C', 'D', 'E', 'F', 'G', 'yok')),
  add column if not exists occupancy_permit text constraint properties_occupancy_permit_check check (occupancy_permit in ('var', 'yok', 'basvuruldu')),
  add column if not exists has_encumbrance boolean,
  add column if not exists toilet_count smallint constraint properties_toilet_count_check check (toilet_count between 0 and 20),
  add column if not exists share_status text constraint properties_share_status_check check (share_status in ('tam', 'hisseli')),
  add column if not exists share_numerator bigint constraint properties_share_numerator_check check (share_numerator between 1 and 999999999999),
  add column if not exists share_denominator bigint constraint properties_share_denominator_check check (share_denominator between 1 and 999999999999),
  add column if not exists crop_info text constraint properties_crop_info_check check (char_length(crop_info) <= 80),
  add column if not exists transit_distance_m integer constraint properties_transit_distance_m_check check (transit_distance_m between 0 and 100000);
comment on column public.properties.closed_on is
  'Satış ya da kiralama günü (Türkiye). İlan bu günden sonraki 3. günün sonuna kadar sitede görünür. Boşsa status_changed_at günü geçerlidir.';
comment on column public.properties.has_encumbrance is 'İpotek ya da haciz var mı. Ayrıntı ve kişi adı tutulmaz.';

-- Gün kuralının veritabanındaki tek yeri: satış gününden sonraki 3. günün sonuna kadar görünür; gün bilinmiyorsa görünmez
create or replace function public.listing_closed_visible(p_closed_on date, p_status_changed_at timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((now() at time zone 'Europe/Istanbul')::date
                  <= coalesce(p_closed_on, (p_status_changed_at at time zone 'Europe/Istanbul')::date) + 3, false);
$$;
revoke all on function public.listing_closed_visible(date, timestamptz) from public;
grant execute on function public.listing_closed_visible(date, timestamptz) to anon, authenticated, service_role;

alter policy "properties_public_read" on public.properties
  using (
    (status = 'published' or (status in ('sold', 'rented') and public.listing_closed_visible(closed_on, status_changed_at)))
    and deleted_at is null
    and organization_id in (select public.active_org_ids())
  );

-- Ada göre properties_before_write'tan sonra çalışır: durum geçişi ve yetkisi orada denetlenmiştir
create or replace function public.properties_closed_on()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Europe/Istanbul')::date;
begin
  if new.status not in ('sold', 'rented') then
    new.closed_on := null;
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.closed_on := coalesce(new.closed_on, v_today);
  elsif old.status not in ('sold', 'rented') then
    -- Panelden işaretlemede gün her zaman bugündür; başka gün ayrı düzeltmeyle yazılır ve işlem kaydına düşer
    new.closed_on := case when (select auth.uid()) is null then coalesce(new.closed_on, v_today) else v_today end;
  elsif new.closed_on is not distinct from old.closed_on or new.closed_on is null then
    new.closed_on := old.closed_on; -- gün silinemez, yalnız düzeltilir
    return new;
  elsif (select auth.uid()) is not null and not public.has_org_permission(new.organization_id, 'properties.publish') then
    raise exception 'publish_forbidden' using errcode = '42501', hint = 'Satış ya da kiralama tarihini değiştirme yetkiniz yok.';
  end if;
  if new.closed_on > v_today then
    raise exception 'closed_on_future' using errcode = 'P0001', hint = 'Satış ya da kiralama tarihi gelecekte olamaz.';
  end if;
  if new.closed_on < (new.created_at at time zone 'Europe/Istanbul')::date then
    raise exception 'closed_on_too_early' using errcode = 'P0001', hint = 'Satış ya da kiralama tarihi, ilanın oluşturulduğu günden önce olamaz.';
  end if;
  return new;
end;
$$;
revoke all on function public.properties_closed_on() from public, anon, authenticated, service_role;
create or replace trigger properties_closed_on
  before insert or update of status, closed_on on public.properties
  for each row execute function public.properties_closed_on();

-- Tarih düzeltmesi her seferinde ayrı kayıt olur (audit_properties'in 10 dakikalık birleştirmesine girmez)
create or replace function public.properties_closed_on_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.write_audit(new.organization_id, 'property.closed_on_changed', 'property', new.id::text, new.reference_no || ' · ' || new.title,
    jsonb_build_object('from', coalesce(old.closed_on, (old.status_changed_at at time zone 'Europe/Istanbul')::date), 'to', new.closed_on));
  return null;
end;
$$;
revoke all on function public.properties_closed_on_audit() from public, anon, authenticated, service_role;
create or replace trigger properties_closed_on_audit
  after update of closed_on on public.properties
  for each row when (old.closed_on is distinct from new.closed_on and new.closed_on is not null and old.status = new.status)
  execute function public.properties_closed_on_audit();

notify pgrst, 'reload schema';
