-- =============================================================================
-- İlana isteğe bağlı bilgiler ve satılan / kiralanan ilanın siteden kalkması (IA) — 3/5 UYGULAMA: supabase/pending/20270620000001_listing_fields.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı · bu paketi bilen uygulama sürümü yayında.
-- Hiçbir ilan satırı değişmez. 3 günü dolmuş satılmış / kiralanmış ilanlar siteden hemen kalkar (sayısı: 01'in 6. satırı).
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
  if not ((exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'properties' and policyname = 'properties_public_read' and cmd = 'SELECT' and permissive = 'PERMISSIVE' and qual like '%deleted_at IS NULL%' and qual like '%active_org_ids()%')
            and to_regprocedure('public.write_audit(uuid,text,text,text,text,jsonb)') is not null and to_regprocedure('public.has_org_permission(uuid,text)') is not null
            and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name = 'status_changed_at'))) then
    raise exception 'DUR: properties_public_read kuralı ya da yardımcı fonksiyonlar beklenen değil (01''in 3. satırı)';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('closed_on', 'energy_class', 'occupancy_permit', 'has_encumbrance', 'toilet_count', 'share_status', 'share_numerator', 'share_denominator', 'crop_info', 'transit_distance_m')) not in (0, 10) then
    raise exception 'DUR: yeni sütunların bir kısmı var — elle incele (01''in 4. satırı)';
  end if;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and ((proname = 'listing_closed_visible' and oid is distinct from to_regprocedure('public.listing_closed_visible(date,timestamp with time zone)')) or (proname = 'properties_closed_on' and oid is distinct from to_regprocedure('public.properties_closed_on()')) or (proname = 'properties_closed_on_audit' and oid is distinct from to_regprocedure('public.properties_closed_on_audit()')))) > 0 then
    raise exception 'DUR: bu paketin fonksiyon adı başka imzayla var — elle incele (01''in 5. satırı)';
  end if;
end
$koruma$;

-- ---- 20270620000001_listing_fields ------------------------------------------------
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
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not coalesce((select count(*) from (values ('listing_closed_visible(date,timestamp with time zone)', false, 'f6fa8c3eb27b787ce62e34edce33e9a5'), ('properties_closed_on()', true, '8e8f94f076876cc6531989812e2f7c80'), ('properties_closed_on_audit()', true, 'e73b64e7fff176de9ad8cc927bba5064')) f (imza, tanimlayan, ozet)
                           join pg_proc p on p.oid = to_regprocedure('public.' || f.imza)
                          where p.prosecdef = f.tanimlayan and p.proconfig @> array['search_path=""'] and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = f.ozet) = 3
          and (select count(*) from pg_trigger t where t.tgenabled = 'O' and not t.tgisinternal and t.tgrelid = to_regclass('public.properties') and t.tgname in ('properties_closed_on', 'properties_closed_on_audit')) = 2
          and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('closed_on', 'energy_class', 'occupancy_permit', 'has_encumbrance', 'toilet_count', 'share_status', 'share_numerator', 'share_denominator', 'crop_info', 'transit_distance_m')) = 10
          and (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.properties') and c.contype = 'c' and c.convalidated and c.conname in ('properties_energy_class_check', 'properties_occupancy_permit_check', 'properties_toilet_count_check', 'properties_share_status_check', 'properties_share_numerator_check', 'properties_share_denominator_check', 'properties_crop_info_check', 'properties_transit_distance_m_check')) = 8, false) then
    raise exception 'KONTROL: fonksiyon gövdesi (04 ile aynı özet), tetikleyici, sütun ya da kısıt beklenen değil; işlem geri alınıyor';
  end if;
  if not (coalesce(has_function_privilege('anon', to_regprocedure('public.listing_closed_visible(date,timestamp with time zone)'), 'execute') and has_function_privilege('authenticated', to_regprocedure('public.listing_closed_visible(date,timestamp with time zone)'), 'execute')
                and not has_function_privilege('anon', to_regprocedure('public.properties_closed_on()'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.properties_closed_on()'), 'execute')
                and not has_function_privilege('anon', to_regprocedure('public.properties_closed_on_audit()'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.properties_closed_on_audit()'), 'execute'), false)
          and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'properties' and policyname = 'properties_public_read' and cmd = 'SELECT' and permissive = 'PERMISSIVE' and qual like '%deleted_at IS NULL%' and qual like '%active_org_ids()%' and qual like '%listing_closed_visible(closed_on, status_changed_at)%')) then
    raise exception 'KONTROL: yetki ya da okuma kuralı beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
