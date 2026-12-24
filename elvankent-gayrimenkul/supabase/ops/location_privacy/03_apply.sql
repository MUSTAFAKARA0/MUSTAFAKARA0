-- =============================================================================
-- Konum gizliliği (KG) — 3/5 UYGULAMA: supabase/pending/20270615000001_location_privacy.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Üç yeni kapalı tablo, beş yeni fonksiyon, bir fonksiyon tanımı, üç tetikleyici; ada / parsel taşınır, yayın noktaları yeniden üretilir.
-- İşlem boyunca ilan ve konum tablosuna YAZMA bekler (okuma, yani site, sürer). Uygulama değişmeden uygulanabilir.
--   Supabase SQL Editor: dosyanın TAMAMI tek sorgu olarak Run · psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 03_apply.sql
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
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.sync_public_location()')), 'yok') not in ('763487b2b491062f1c94a850a39cd0a3', '2a41aa8fc97c3fdc0b59f89bf4a7a613') then
    raise exception 'DUR: sync_public_location() gövdesi incelenen sürümle aynı değil (ön koşul modülü eksik ya da farklı)';
  end if;
  if not (to_regprocedure('extensions.gen_random_bytes(integer)') is not null) then
    raise exception 'DUR: extensions.gen_random_bytes yok (pgcrypto)';
  end if;
  if (select count(*) from pg_trigger t where t.tgrelid in (to_regclass('public.properties'), to_regclass('public.property_locations')) and not t.tgisinternal and t.tgenabled <> 'O') <> 0 then
    raise exception 'DUR: properties ya da property_locations üzerinde kapalı tetikleyici var';
  end if;
  -- İki tablo tek yerde, uygulamanın yazma sırasıyla (konum kaydı → ilan) kilitlenir; okuma sürer. 3 sn içinde alınamazsa işlem durur
  lock table public.property_locations, public.properties in share row exclusive mode;
end
$koruma$;

-- ---- 20270615000001_location_privacy ----------------------------------------------------
-- Bileşik yabancı anahtarın hedefi. Kısıt yerine indeks: ADD CONSTRAINT işlem sonuna kadar OKUMAYI da kilitlerdi
create unique index if not exists properties_id_org_key on public.properties (id, organization_id);

create table if not exists public.property_parcels (
  property_id uuid primary key,
  organization_id uuid not null,
  block_no text check (char_length(block_no) <= 20),
  parcel_no text check (char_length(parcel_no) <= 20),
  updated_at timestamptz not null default now(),
  -- Kaydın ofisi ilanın ofisiyle AYNI olmak zorunda. Ertelenmiş: ilan satırından hemen önce yazılır, ilan eklenmezse işlem geri alınır
  constraint property_parcels_property_fkey foreign key (property_id, organization_id)
    references public.properties (id, organization_id) on delete cascade deferrable initially deferred
);
comment on table public.property_parcels is
  'İlanın ada / parsel numarası: taşınmazı kadastroda tekil bulur, ziyaretçiye ve başka ofise kapalıdır. Yazma yalnız properties üzerinden (tetikleyici).';
create index if not exists property_parcels_org_idx on public.property_parcels (organization_id);
alter table public.property_parcels enable row level security;
revoke all on public.property_parcels from public, anon, authenticated;
grant select on public.property_parcels to authenticated;
drop policy if exists property_parcels_member_read on public.property_parcels;
create policy property_parcels_member_read on public.property_parcels for select to authenticated
  using (exists (select 1 from public.properties p
                  where p.id = property_parcels.property_id and p.organization_id in (select public.user_org_ids('properties.read'))));

-- properties.block_no / parcel_no yalnız GİRİŞ kapısıdır: değer kapalı tabloya taşınır, sütun boş kalır.
--   null = dokunma (eski panel bu sütunları boş görür; boş görünen alan kayıtlı değeri silemez) · '' = sil · dolu = yaz
-- Ad zz_: abonelik kilidi, çöp kutusu ve yayın denetimleri istemcinin gönderdiği satırı ÖNCE görür.
create or replace function public.property_parcels_capture()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.property_parcels;
  v_block text;
  v_parcel text;
  v_fields text[];
begin
  if new.block_no is null and new.parcel_no is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    -- BEFORE INSERT, ekleme sonunda YOKSAYILSA bile çalışır (ON CONFLICT DO NOTHING). Bu kimlikte ilan varsa hiçbir kayda dokunulmaz:
    -- satır yoksayılırsa değer de gider, birleştirilirse (DO UPDATE) aşağıdaki UPDATE kolu yetki denetiminden sonra yazar
    if exists (select 1 from public.properties p where p.id = new.id) then
      return new;
    end if;
    v_block := nullif(btrim(new.block_no), '');
    v_parcel := nullif(btrim(new.parcel_no), '');
    if v_block is not null or v_parcel is not null then
      insert into public.property_parcels (property_id, organization_id, block_no, parcel_no)
      values (new.id, new.organization_id, v_block, v_parcel);
    end if;
    new.block_no := null;
    new.parcel_no := null;
    return new;
  end if;

  select * into v_old from public.property_parcels x where x.property_id = old.id for update;
  v_block := case when new.block_no is null then v_old.block_no else nullif(btrim(new.block_no), '') end;
  v_parcel := case when new.parcel_no is null then v_old.parcel_no else nullif(btrim(new.parcel_no), '') end;
  if v_block is distinct from v_old.block_no or v_parcel is distinct from v_old.parcel_no then
    insert into public.property_parcels (property_id, organization_id, block_no, parcel_no)
    values (old.id, old.organization_id, v_block, v_parcel)
    on conflict (property_id) do update
      set block_no = excluded.block_no, parcel_no = excluded.parcel_no, updated_at = now();
    -- Denetim: sütun boş kaldığı için audit_properties bu değişikliği göremez. Aynı biçim ve aynı 10 dakika kuralıyla burada
    -- yazılır; aynı istekte değişen diğer alanlar da eklenir (audit_properties ikinci kaydı yazmaz)
    if not exists (
      select 1 from public.audit_logs a
       where a.target_type = 'property' and a.target_id = old.id::text and a.action = 'property.updated'
         and a.actor_id is not distinct from (select auth.uid()) and a.created_at > now() - interval '10 minutes'
    ) then
      v_fields := array(
        select f from unnest(public.audit_changed_fields(to_jsonb(old), to_jsonb(new))) as f
         where f not in ('status', 'price', 'currency', 'published_at', 'deleted_at', 'deleted_by', 'block_no', 'parcel_no')
        union
        select 'block_no' where v_block is distinct from v_old.block_no
        union
        select 'parcel_no' where v_parcel is distinct from v_old.parcel_no
        order by 1);
      perform public.write_audit(old.organization_id, 'property.updated', 'property', old.id::text,
        new.reference_no || ' · ' || new.title, jsonb_build_object('fields', to_jsonb(v_fields)));
    end if;
  end if;
  new.block_no := null;
  new.parcel_no := null;
  return new;
end;
$$;
revoke all on function public.property_parcels_capture() from public, anon, authenticated, service_role;

-- Yaklaşık gösterimin yayın noktaları (çapa). Aynı ofisin aynı yerdeki ilanları aynı çapayı kullanır; küçük düzeltme çapayı değiştirmez.
-- İki tablo da hiçbir API rolüne (service_role dahil) açık değildir.
create table if not exists public.location_anchors (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  latitude numeric(9, 6) not null,
  longitude numeric(9, 6) not null,
  public_latitude numeric(9, 6) not null,
  public_longitude numeric(9, 6) not null,
  created_at timestamptz not null default now()
);
create index if not exists location_anchors_area_idx on public.location_anchors (organization_id, latitude, longitude);
create table if not exists public.location_anchor_links (
  property_id uuid primary key,
  organization_id uuid not null,
  anchor_id bigint not null references public.location_anchors (id) on delete cascade,
  constraint location_anchor_links_property_fkey foreign key (property_id, organization_id)
    references public.properties (id, organization_id) on delete cascade
);
create index if not exists property_locations_area_idx on public.property_locations (organization_id, latitude, longitude);
create index if not exists location_anchor_links_anchor_idx on public.location_anchor_links (anchor_id);
alter table public.location_anchors enable row level security;
alter table public.location_anchor_links enable row level security;
revoke all on public.location_anchors, public.location_anchor_links from public, anon, authenticated, service_role;
revoke all on sequence public.location_anchors_id_seq from public, anon, authenticated, service_role;

create or replace function public._location_anchor(p_org uuid, p_property uuid, p_lat numeric, p_lng numeric, out o_lat numeric, out o_lng numeric)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  k_lat constant double precision := 111200;
  k_lng double precision := 111320 * greatest(cos(radians(p_lat::double precision)), 0.1);
  v_anchor public.location_anchors;
  v_bytes bytea;
  v_u double precision[];
  v_lat double precision;
  v_lng double precision;
begin
  for v_try in 1..2 loop
    -- 1) ilanın kendi çapası (60 m'ye kadar): küçük düzeltmede yayın noktası oynamaz
    select a.* into v_anchor
      from public.location_anchor_links k join public.location_anchors a on a.id = k.anchor_id
     where k.property_id = p_property and k.organization_id = p_org
       and sqrt(power((a.latitude - p_lat)::double precision * k_lat, 2) + power((a.longitude - p_lng)::double precision * k_lng, 2)) <= 60;
    exit when found;
    -- 2) aynı ofisin 15 m içindeki en yakın ilanının çapası (kopya, aynı bina)
    select a.* into v_anchor
      from public.property_locations l
      join public.location_anchor_links k on k.property_id = l.property_id
      join public.location_anchors a on a.id = k.anchor_id
     where l.organization_id = p_org and k.organization_id = p_org and l.property_id is distinct from p_property
       and l.latitude between p_lat - 0.00015 and p_lat + 0.00015
       and l.longitude between p_lng - (16 / k_lng)::numeric and p_lng + (16 / k_lng)::numeric
       and sqrt(power((l.latitude - p_lat)::double precision * k_lat, 2) + power((l.longitude - p_lng)::double precision * k_lng, 2)) <= 15
       and sqrt(power((a.latitude - p_lat)::double precision * k_lat, 2) + power((a.longitude - p_lng)::double precision * k_lng, 2)) <= 60
     order by power((l.latitude - p_lat)::double precision * k_lat, 2) + power((l.longitude - p_lng)::double precision * k_lng, 2), a.id
     limit 1;
    exit when found;
    -- 3) 45 m içindeki EN ESKİ çapa: sonradan açılan çapa bu yanıtı değiştirmez (silinip yeniden açılan ilan)
    select a.* into v_anchor
      from public.location_anchors a
     where a.organization_id = p_org
       and a.latitude between p_lat - 0.00042 and p_lat + 0.00042
       and a.longitude between p_lng - (46 / k_lng)::numeric and p_lng + (46 / k_lng)::numeric
       and sqrt(power((a.latitude - p_lat)::double precision * k_lat, 2) + power((a.longitude - p_lng)::double precision * k_lng, 2)) <= 45
     order by a.id
     limit 1;
    exit when found or v_try = 2;
    -- Yeni çapa gerekiyor: aynı ofisin eşzamanlı ilk kayıtları sıraya girer ve kilitten sonra yeniden bakar (tek çapa)
    perform pg_advisory_xact_lock(hashtextextended('karay.konum:' || p_org::text, 0));
  end loop;

  if v_anchor.id is null then
    -- 4) Merkez: gerçek noktadan 0–45 m. Yayın noktası: merkezden 115–235 m. Bu çapayı kullanan ilan merkezden en çok 60 m uzakta olabildiği
    --    için yayın noktasının gerçek noktaya uzaklığı 55–295 m aralığındadır
    v_bytes := extensions.gen_random_bytes(24);
    for i in 0..3 loop
      v_u[i + 1] := ('x' || encode(substring(v_bytes from i * 6 + 1 for 6), 'hex'))::bit(48)::bigint / 281474976710656.0;
    end loop;
    v_lat := p_lat + 45 * sqrt(v_u[1]) * cos(2 * pi() * v_u[2]) / k_lat;
    v_lng := p_lng + 45 * sqrt(v_u[1]) * sin(2 * pi() * v_u[2]) / k_lng;
    insert into public.location_anchors (organization_id, latitude, longitude, public_latitude, public_longitude)
    values (p_org, v_lat, v_lng,
            v_lat + sqrt(13225 + 42000 * v_u[3]) * cos(2 * pi() * v_u[4]) / k_lat,
            v_lng + sqrt(13225 + 42000 * v_u[3]) * sin(2 * pi() * v_u[4]) / k_lng)
    returning * into v_anchor;
  end if;

  if p_property is not null then
    insert into public.location_anchor_links as k (property_id, organization_id, anchor_id)
    values (p_property, p_org, v_anchor.id)
    on conflict (property_id) do update
      set anchor_id = excluded.anchor_id
      where k.anchor_id <> excluded.anchor_id;
  end if;
  o_lat := v_anchor.public_latitude;
  o_lng := v_anchor.public_longitude;
end;
$$;
revoke all on function public._location_anchor(uuid, uuid, numeric, numeric) from public, anon, authenticated, service_role;

-- Yayın noktası TEK yerde hesaplanır
create or replace function public._public_location(
  p_org uuid, p_property uuid, p_precision public.location_precision, p_lat numeric, p_lng numeric, p_district integer, p_neighborhood integer,
  out o_lat numeric, out o_lng numeric
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_lat is null or p_lng is null or p_precision = 'neighborhood' then
    o_lat := coalesce((select n.latitude from public.neighborhoods n where n.id = p_neighborhood),
                      (select d.latitude from public.districts d where d.id = p_district));
    o_lng := coalesce((select n.longitude from public.neighborhoods n where n.id = p_neighborhood),
                      (select d.longitude from public.districts d where d.id = p_district));
  elsif p_precision = 'approximate' then
    select k.o_lat, k.o_lng into o_lat, o_lng from public._location_anchor(p_org, p_property, p_lat, p_lng) k;
  else
    o_lat := p_lat;
    o_lng := p_lng;
  end if;
  o_lat := round(o_lat, 6);
  o_lng := round(o_lng, 6);
end;
$$;
revoke all on function public._public_location(uuid, uuid, public.location_precision, numeric, numeric, integer, integer) from public, anon, authenticated, service_role;

-- KİLİT SIRASI: konum kaydı → ilan. Konum kaydını yazan, ilan satırını burada bekler; ilanı yazan ise konum kaydını HİÇ beklemez
-- (properties_location_precision_sync kilitli satırı atlar, eşitlemeyi kilidi tutan bu işlem yapar). Karşılıklı bekleme oluşmaz.
create or replace function public.sync_public_location()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.properties;
  v_precision public.location_precision;
  v_lat numeric;
  v_lng numeric;
begin
  -- Kaydı properties_public_location açtı: yayın noktası orada hesaplanıyor
  if current_setting('karay.konum_kaynagi', true) = 'ilan' then
    return new;
  end if;
  -- Yalnız hassasiyet değişti ve ilanda zaten aynı: yayın noktası hazır (karşılıklı tetiklenme burada biter)
  if tg_op = 'UPDATE' and new.latitude is not distinct from old.latitude and new.longitude is not distinct from old.longitude
     and new.precision is distinct from old.precision
     and exists (select 1 from public.properties x where x.id = new.property_id and x.location_precision = new.precision) then
    return new;
  end if;
  select * into p from public.properties x where x.id = new.property_id for no key update;
  v_precision := case when new.latitude is null or new.longitude is null then 'neighborhood'::public.location_precision
                      -- Yazan gösterimi değiştirmediyse ilandaki güncel seçim esastır (o arada panelde değişmiş olabilir)
                      when tg_op = 'UPDATE' and new.precision is not distinct from old.precision then p.location_precision
                      else new.precision end;
  select r.o_lat, r.o_lng into v_lat, v_lng
    from public._public_location(p.organization_id, p.id, v_precision, new.latitude, new.longitude, p.district_id, p.neighborhood_id) r;
  update public.properties
     set public_latitude = v_lat, public_longitude = v_lng, location_precision = v_precision
   where id = new.property_id;
  if new.latitude is not null and new.longitude is not null and new.precision is distinct from v_precision then
    update public.property_locations set precision = v_precision where property_id = new.property_id;
  end if;
  return new;
end;
$$;
revoke all on function public.sync_public_location() from public, anon, authenticated;

-- İlanda "Sitede gösterim" ya da mahalle / ilçe değişince yayın noktası AYNI güncellemede yeniden hesaplanır (BEFORE: ilana ikinci yazma yok)
create or replace function public.properties_public_location()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  l record;
  v_lat numeric;
  v_lng numeric;
begin
  select x.latitude, x.longitude into l from public.property_locations x where x.property_id = new.id;
  if found then
    v_lat := l.latitude;
    v_lng := l.longitude;
  elsif new.public_latitude is null or new.public_longitude is null then
    return new; -- hiç nokta girilmemiş, sitede de nokta yok
  elsif old.location_precision <> 'neighborhood' then
    -- Gerçek nokta kaydı olmayan (içe aktarılmış) ilan: yayındaki nokta kapalı konum kaydına alınır; gösterim gidip gelince kaymaz ve kaybolmaz
    v_lat := old.public_latitude;
    v_lng := old.public_longitude;
    if v_lat is not null and v_lng is not null then
      perform set_config('karay.konum_kaynagi', 'ilan', true);
      insert into public.property_locations (property_id, organization_id, latitude, longitude, precision)
      values (new.id, new.organization_id, v_lat, v_lng, new.location_precision)
      on conflict (property_id) do nothing;
      perform set_config('karay.konum_kaynagi', '', true);
    end if;
  end if;
  select r.o_lat, r.o_lng into new.public_latitude, new.public_longitude
    from public._public_location(new.organization_id, new.id, new.location_precision, v_lat, v_lng, new.district_id, new.neighborhood_id) r;
  return new;
end;
$$;
revoke all on function public.properties_public_location() from public, anon, authenticated, service_role;

-- property_locations.precision ilandaki seçimle aynı kalır (ilan kopyalama ve sonraki kayıtlar bu sütunu okur)
create or replace function public.properties_location_precision_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Kilitli kayıt BEKLENMEZ: kilidi tutan işlem sync_public_location içinde ilanı bekliyor ve bu seçimi kendisi eşitler
  update public.property_locations
     set precision = new.location_precision
   where property_id in (select x.property_id from public.property_locations x
                          where x.property_id = new.id and x.precision is distinct from new.location_precision
                            for update skip locked);
  return null;
end;
$$;
revoke all on function public.properties_location_precision_sync() from public, anon, authenticated, service_role;

create or replace trigger zz_property_parcels_capture
  before insert or update of block_no, parcel_no on public.properties
  for each row execute function public.property_parcels_capture();
create or replace trigger zz_properties_public_location
  before update of location_precision, district_id, neighborhood_id on public.properties
  for each row when (old.location_precision is distinct from new.location_precision
                     or old.district_id is distinct from new.district_id or old.neighborhood_id is distinct from new.neighborhood_id)
  execute function public.properties_public_location();
create or replace trigger zz_properties_location_precision
  after update of location_precision on public.properties
  for each row when (old.location_precision is distinct from new.location_precision)
  execute function public.properties_location_precision_sync();

-- ---- Var olan kayıtlar (tetikleyiciler kapalı: updated_at, denetim kaydı ve eşleştirme etkilenmez; çöp kutusundaki ilan da güncellenir) ----
alter table public.property_locations disable trigger user;
alter table public.properties disable trigger user;

insert into public.property_parcels (property_id, organization_id, block_no, parcel_no)
select p.id, p.organization_id, nullif(btrim(p.block_no), ''), nullif(btrim(p.parcel_no), '')
  from public.properties p
 where nullif(btrim(p.block_no), '') is not null or nullif(btrim(p.parcel_no), '') is not null
on conflict (property_id) do update
  set block_no = coalesce(excluded.block_no, public.property_parcels.block_no),
      parcel_no = coalesce(excluded.parcel_no, public.property_parcels.parcel_no);
set constraints all immediate;
update public.properties set block_no = null, parcel_no = null where block_no is not null or parcel_no is not null;

-- Konum kaydı olmayan (içe aktarılmış) ilan için konum kaydı açılır
insert into public.property_locations (property_id, organization_id, latitude, longitude, precision)
select p.id, p.organization_id, p.public_latitude, p.public_longitude, p.location_precision
  from public.properties p
 where p.location_precision <> 'neighborhood' and p.public_latitude is not null and p.public_longitude is not null
   and not exists (select 1 from public.property_locations l where l.property_id = p.id)
   and (p.public_latitude, p.public_longitude) is distinct from (coalesce((select x.latitude from public.neighborhoods x where x.id = p.neighborhood_id), (select x.latitude from public.districts x where x.id = p.district_id)), coalesce((select x.longitude from public.neighborhoods x where x.id = p.neighborhood_id), (select x.longitude from public.districts x where x.id = p.district_id)));

-- Konum kaydındaki gösterim, ilandaki seçimle eşitlenir
update public.property_locations l
   set precision = p.location_precision
  from public.properties p
 where p.id = l.property_id and l.precision is distinct from p.location_precision;
-- Bütün yaklaşık noktalar, en eski ilandan başlayarak (belirlenimli sıra: aynı yerin çapasını ilk ilan açar)
do $yayin$
declare r record;
begin
  for r in
    select p.id, p.organization_id, p.district_id, p.neighborhood_id, l.latitude, l.longitude
      from public.properties p join public.property_locations l on l.property_id = p.id
     where p.location_precision = 'approximate' and l.latitude is not null and l.longitude is not null
     order by p.created_at, p.id
  loop
    update public.properties p set public_latitude = k.o_lat, public_longitude = k.o_lng
      from public._public_location(r.organization_id, r.id, 'approximate', r.latitude, r.longitude, r.district_id, r.neighborhood_id) k
     where p.id = r.id and (p.public_latitude, p.public_longitude) is distinct from (k.o_lat, k.o_lng);
  end loop;
end
$yayin$;
-- Mahalle gösterimi, noktası girilmemiş ve kesin gösterim (rastgelelik yok)
with yeni as (
  select p.id, r.o_lat, r.o_lng
    from public.properties p
    left join public.property_locations l on l.property_id = p.id
    cross join lateral public._public_location(p.organization_id, p.id, p.location_precision, l.latitude, l.longitude, p.district_id, p.neighborhood_id) r
   where (p.location_precision <> 'approximate' or l.latitude is null or l.longitude is null)
     and (l.property_id is not null or (p.public_latitude is not null and p.public_longitude is not null))
)
update public.properties p
   set public_latitude = y.o_lat, public_longitude = y.o_lng
  from yeni y
 where y.id = p.id and (p.public_latitude, p.public_longitude) is distinct from (y.o_lat, y.o_lng);

alter table public.properties enable trigger user;
alter table public.property_locations enable trigger user;

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.property_parcels_capture()')) is distinct from '2b1fbd92a70673e8e5d8c1d6cd71e8d9'
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public._location_anchor(uuid, uuid, numeric, numeric)')) is distinct from '6facbada7e56929fce97fbd2f1c65761'
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public._public_location(uuid, uuid, public.location_precision, numeric, numeric, integer, integer)')) is distinct from '8d5cda730e22a72e6cbf5be3a400eebd'
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.sync_public_location()')) is distinct from '2a41aa8fc97c3fdc0b59f89bf4a7a613'
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.properties_public_location()')) is distinct from 'fbd9fdc37fff33e58181de2a0757142e'
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.properties_location_precision_sync()')) is distinct from 'fca3c57142a3706ca47f669e0e12c383' then
    raise exception 'KONTROL: gövde özetleri beklenen değil; işlem geri alınıyor';
  end if;
  if (select count(*) from pg_trigger t where t.tgrelid = to_regclass('public.properties') and t.tgname in ('zz_property_parcels_capture', 'zz_properties_public_location', 'zz_properties_location_precision') and t.tgenabled = 'O') <> 3 or (select count(*) from pg_trigger t where t.tgrelid in (to_regclass('public.properties'), to_regclass('public.property_locations')) and not t.tgisinternal and t.tgenabled <> 'O') <> 0 or not (exists (select 1 from pg_class c where c.oid = to_regclass('public.property_parcels') and c.relrowsecurity) and not exists (select 1 from information_schema.role_table_grants g where g.table_schema = 'public' and g.table_name = 'property_parcels' and (g.grantee in ('anon', 'PUBLIC') or (g.grantee = 'authenticated' and g.privilege_type <> 'SELECT')))) or not ((select count(*) from pg_class c where c.oid in (to_regclass('public.location_anchors'), to_regclass('public.location_anchor_links')) and c.relrowsecurity) = 2 and not exists (select 1 from information_schema.role_table_grants g where g.table_schema = 'public' and g.table_name in ('location_anchors', 'location_anchor_links') and g.grantee in ('anon', 'authenticated', 'PUBLIC', 'service_role')) and not exists (select 1 from pg_policies x where x.schemaname = 'public' and x.tablename in ('location_anchors', 'location_anchor_links')) and not exists (select 1 from pg_proc x cross join (values ('anon'), ('authenticated'), ('service_role')) r(rol) where x.pronamespace = 'public'::regnamespace and x.proname in ('_location_anchor', '_public_location') and has_function_privilege(r.rol, x.oid, 'execute'))) then
    raise exception 'KONTROL: tetikleyiciler ya da kapalı tabloların yetkileri beklenen değil; işlem geri alınıyor';
  end if;
  if (select count(*) from public.properties p where p.block_no is not null or p.parcel_no is not null) <> 0 or (select count(*) from public.properties p join public.property_locations l on l.property_id = p.id where p.location_precision = 'approximate' and l.latitude is not null and l.longitude is not null and (p.public_latitude is null or p.public_longitude is null or (6371000 * 2 * asin(least(1, sqrt(power(sin(radians((p.public_latitude - l.latitude)::float8 / 2)), 2) + cos(radians(l.latitude::float8)) * cos(radians(p.public_latitude::float8)) * power(sin(radians((p.public_longitude - l.longitude)::float8 / 2)), 2))))) not between 50 and 300)) <> 0 or (select count(*) from public.properties p join public.property_locations l on l.property_id = p.id where l.precision <> p.location_precision or (p.location_precision = 'neighborhood' and (p.public_latitude, p.public_longitude) is distinct from (round(coalesce((select x.latitude from public.neighborhoods x where x.id = p.neighborhood_id), (select x.latitude from public.districts x where x.id = p.district_id)), 6), round(coalesce((select x.longitude from public.neighborhoods x where x.id = p.neighborhood_id), (select x.longitude from public.districts x where x.id = p.district_id)), 6)))) <> 0 or (select count(*) from public.properties p left join public.property_locations l on l.property_id = p.id where p.location_precision = 'approximate' and p.public_latitude is not null and p.public_longitude is not null and (l.property_id is null or not (l.latitude is not null and l.longitude is not null)) and (p.public_latitude, p.public_longitude) is distinct from (round(coalesce((select x.latitude from public.neighborhoods x where x.id = p.neighborhood_id), (select x.latitude from public.districts x where x.id = p.district_id)), 6), round(coalesce((select x.longitude from public.neighborhoods x where x.id = p.neighborhood_id), (select x.longitude from public.districts x where x.id = p.district_id)), 6))) <> 0 or (select count(*) from public.property_parcels x left join public.properties p on p.id = x.property_id and p.organization_id = x.organization_id where p.id is null) <> 0 or (select count(*) from public.location_anchor_links x left join public.properties p on p.id = x.property_id and p.organization_id = x.organization_id left join public.location_anchors a on a.id = x.anchor_id and a.organization_id = x.organization_id where p.id is null or a.id is null) <> 0 then
    raise exception 'KONTROL: var olan kayıtlar beklendiği gibi dönüştürülmedi; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

select count(*) as ilan, (select count(*) from public.property_parcels) as ada_parsel_kaydi from public.properties;
