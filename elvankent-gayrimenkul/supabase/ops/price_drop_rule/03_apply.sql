-- =============================================================================
-- Fiyat düşüşü kuralı (PD) — 3/5 UYGULAMA: supabase/pending/20270614000006_price_drop_rule.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Boş bir sütun (varsayılansız: tablo yeniden yazılmaz) ve istemciye kapalı bir tablo eklenir, tabloya yayındaki ilanların fiyatı yazılır,
-- iki fonksiyonun tanımı değişir; hiçbir ilan satırı DEĞİŞMEZ. İşlem boyunca ilan tablosu kilitlidir (kısa).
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
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.properties_before_write()')), 'yok') not in ('bbb3199c1fa99a54aa10980485dcc616', '5901e4e2b6feded3e3679153cafdb8ec')
     or coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.audit_changed_fields(jsonb,jsonb)')), 'yok') not in ('0130b41d5b602954f6d0e205c74e161c', '9245575150c169ce99b81ec919c815a0') then
    raise exception 'DUR: properties_before_write ya da audit_changed_fields gövdesi incelenen sürümle aynı değil';
  end if;
end
$koruma$;

-- ---- 20270614000006_price_drop_rule ----------------------------------------------------
alter table public.properties
  add column if not exists price_previous_currency public.currency_code;
comment on column public.properties.price_previous_currency is
  'Önceki fiyatın para birimi. Yalnız doğrulanmış (yayındaki ilanda gerçek) düşüşte dolar; boşsa kayıt bu kuraldan eskidir.';

-- Ziyaretçinin gördüğü fiyat dönemleri. Kişisel veri yok; yalnız properties_before_write yazar, istemci okuyamaz. 90 günden eskisi silinir.
create table if not exists public.property_public_prices (
  id bigint generated always as identity primary key,
  property_id uuid not null references public.properties (id) on delete cascade,
  price numeric(14, 2),
  currency public.currency_code not null,
  listing_type public.listing_type not null,
  -- live: yayındayken yazıldı · seed: kural devreye girdiğinde yürürlükteki fiyat · history: eski fiyat geçmişinden (yaklaşık)
  source text not null default 'live' check (source in ('live', 'seed', 'history')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  -- Kesintisiz yayında, aynı para birimi ve türde olunan sürenin başı
  run_started_at timestamptz not null default now(),
  -- Yayındayken bu dönemin yerini aldığı dönem (yayına girişte boş)
  prev_id bigint,
  -- Bu dönemde ilanda gösterilen düşüş
  previous_price numeric(14, 2),
  previous_currency public.currency_code,
  dropped_at timestamptz
);
create unique index if not exists property_public_prices_open_idx on public.property_public_prices (property_id) where ended_at is null;
create index if not exists property_public_prices_property_idx on public.property_public_prices (property_id, ended_at);
alter table public.property_public_prices enable row level security;
revoke all on public.property_public_prices from public, anon, authenticated;
revoke all on sequence public.property_public_prices_id_seq from public, anon, authenticated;

-- Şu an yayındaki ilanlar: yürürlükteki fiyat "şimdi başladı" sayılır (temkinli; ilk 24 saatte yeni düşüş yazılmaz). Son 30 günün aynı
-- birimdeki eski fiyatları ve şu an yayında olmayan ilanların son fiyatı yalnız karşılaştırma fiyatını AŞAĞI çekebilir. İlan satırları değişmez.
insert into public.property_public_prices (property_id, price, currency, listing_type, source, started_at, ended_at)
select g.property_id, g.price, g.currency, g.listing_type, 'history', greatest(g.started_at, g.published_at), g.ended_at
  from (
    select p.id as property_id, p.published_at, p.currency, p.listing_type,
           coalesce(h.old_price, lag(h.new_price) over w) as price, -- fiyat arada boşaltıldıysa old_price boştur
           coalesce(lag(h.currency) over w, h.currency) as eski_birim,
           coalesce(lag(h.changed_at) over w, p.published_at) as started_at, h.changed_at as ended_at
      from public.properties p
      join public.property_price_history h on h.property_id = p.id
     where p.published_at is not null
       and not exists (select 1 from public.property_public_prices x where x.property_id = p.id)
    window w as (partition by p.id order by h.changed_at, h.id)
  ) g
 where g.price is not null and g.eski_birim = g.currency
   and g.ended_at > greatest(g.published_at, now() - interval '30 days')
   and g.ended_at - greatest(g.started_at, g.published_at) >= interval '1 hour';
insert into public.property_public_prices (property_id, price, currency, listing_type, source, started_at, ended_at)
select p.id, p.price, p.currency, p.listing_type, 'history', p.published_at, now()
  from public.properties p
 where p.published_at is not null and (p.status <> 'published' or p.deleted_at is not null)
   and not exists (select 1 from public.property_public_prices x where x.property_id = p.id and x.source <> 'history')
   and not exists (select 1 from public.property_public_prices x where x.property_id = p.id and x.price is not distinct from p.price
                     and x.ended_at >= greatest(p.status_changed_at, p.deleted_at));
insert into public.property_public_prices (property_id, price, currency, listing_type, source, previous_price, previous_currency, dropped_at)
select p.id, p.price, p.currency, p.listing_type, 'seed', p.price_previous, p.price_previous_currency, p.price_dropped_at
  from public.properties p
 where p.status = 'published' and p.deleted_at is null
   and not exists (select 1 from public.property_public_prices x where x.property_id = p.id and x.ended_at is null);

-- Yeni sistem alanları değişiklik geçmişine gürültü yazmaz (price_previous ve price_dropped_at gibi)
create or replace function public.audit_changed_fields(p_old jsonb, p_new jsonb)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(key order by key), '{}')
    from jsonb_each(p_new) as n(key, value)
   where n.value is distinct from p_old -> n.key
     and key not in ('updated_at', 'updated_by', 'status_changed_at', 'price_changed_at',
                     'price_dropped_at', 'price_previous', 'price_previous_currency', 'public_latitude', 'public_longitude',
                     'location_precision', 'floor_position', 'rooms_label');
$$;

create or replace function public.properties_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_prefix text;
  v_year integer;
  v_missing text[] := '{}';
  v_allowed boolean;
  v_max integer;
  v_was_public boolean;
  v_is_public boolean;
  v_price_edit boolean;
  v_same boolean;
  v_cur public.property_public_prices;
  v_reference numeric;
  v_held boolean;
  v_known boolean;
begin
  if tg_op = 'INSERT' then
    if v_actor is not null then
      new.published_at := null;
      new.price_previous := null;
      new.price_changed_at := null;
      new.price_dropped_at := null;
      new.price_previous_currency := null;
      new.deleted_at := null;
      new.deleted_by := null;
    end if;
    if v_actor is not null and new.status not in ('draft', 'pending') then
      raise exception 'invalid_initial_status' using errcode = 'P0001',
        hint = 'Yeni ilan taslak olarak oluşturulur; yayın kontrol listesinden sonra yayınlanır.';
    end if;

    select max_properties into v_max from public.org_plan(new.organization_id);
    if v_max is not null and (
      select count(*) from public.properties
       where organization_id = new.organization_id and deleted_at is null
    ) >= v_max then
      raise exception 'plan_limit_properties' using errcode = 'P0001',
        hint = 'Planınızın ilan limitine ulaşıldı.';
    end if;

    select reference_prefix into v_prefix from public.organizations where id = new.organization_id;
    v_year := extract(year from now())::int;
    new.reference_no := v_prefix || '-' || v_year || '-'
      || lpad(public.next_org_counter(new.organization_id, 'property', v_year)::text, 4, '0');
    new.created_by := coalesce(new.created_by, v_actor);
    new.status_changed_at := now();
  else
    if new.organization_id <> old.organization_id then
      raise exception 'organization_immutable' using errcode = '42501';
    end if;
    if new.reference_no <> old.reference_no then
      raise exception 'reference_no_immutable' using errcode = '42501';
    end if;
    -- Sistem tarafından yönetilen alanlar istemciden değiştirilemez
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.published_at := old.published_at;
    new.status_changed_at := old.status_changed_at;
    new.price_previous := old.price_previous;
    new.price_changed_at := old.price_changed_at;
    new.price_dropped_at := old.price_dropped_at;
    new.price_previous_currency := old.price_previous_currency;
    new.deleted_by := old.deleted_by;
    new.updated_by := coalesce(v_actor, new.updated_by);

    -- Çöp kutusundaki ilan düzenlenemez; yalnızca geri yüklenebilir
    if old.deleted_at is not null and new.deleted_at is not null then
      raise exception 'property_deleted' using errcode = 'P0001',
        hint = 'Bu ilan çöp kutusunda. Düzenlemek için önce geri yükleyin.';
    end if;
    if (old.deleted_at is null) <> (new.deleted_at is null) then
      if v_actor is not null and not public.has_org_permission(new.organization_id, 'properties.delete') then
        raise exception 'delete_forbidden' using errcode = '42501';
      end if;
      new.deleted_by := case when new.deleted_at is null then null else v_actor end;
    end if;
  end if;

  -- Slug: boşsa başlıktan üretilir; organizasyon içinde benzersiz yapılır
  if new.slug is null or btrim(new.slug) = '' then
    new.slug := public.slugify(new.title);
  end if;
  if tg_op = 'INSERT' or new.slug <> old.slug then
    new.slug := public.unique_slug('properties', new.organization_id, coalesce(nullif(new.slug, ''), 'ilan'), new.id);
  end if;

  -- Kategori emlak tipinden gelir
  select pt.category into new.category from public.property_types pt where pt.id = new.property_type_id;
  if new.category is null then
    raise exception 'invalid_property_type' using errcode = '23503';
  end if;

  -- Konum tutarlılığı (il > ilçe > mahalle)
  if new.district_id is not null and not exists (
    select 1 from public.districts d where d.id = new.district_id and d.city_id = new.city_id
  ) then
    raise exception 'district_city_mismatch' using errcode = '23514', hint = 'İlçe seçilen ile ait değil.';
  end if;
  if new.neighborhood_id is not null and not exists (
    select 1 from public.neighborhoods n where n.id = new.neighborhood_id and n.district_id = new.district_id
  ) then
    raise exception 'neighborhood_district_mismatch' using errcode = '23514', hint = 'Mahalle seçilen ilçeye ait değil.';
  end if;

  -- Durum geçişleri
  if tg_op = 'UPDATE' and new.status <> old.status then
    v_allowed := case old.status
      when 'draft' then new.status in ('pending', 'published', 'archived')
      when 'pending' then new.status in ('draft', 'published', 'archived')
      when 'published' then new.status in ('draft', 'pending', 'sold', 'rented', 'archived')
      when 'sold' then new.status in ('published', 'archived')
      when 'rented' then new.status in ('published', 'archived')
      when 'archived' then new.status in ('draft', 'published')
      else false
    end;
    if not v_allowed then
      raise exception 'invalid_status_transition' using errcode = 'P0001',
        hint = format('"%s" durumundan "%s" durumuna geçilemez.', old.status, new.status);
    end if;
    -- Herkese açık görünürlüğü değiştiren geçişler yayın yetkisi ister
    if v_actor is not null
       and (old.status in ('published', 'sold', 'rented') or new.status in ('published', 'sold', 'rented'))
       and not public.has_org_permission(new.organization_id, 'properties.publish') then
      raise exception 'publish_forbidden' using errcode = '42501',
        hint = 'Yayındaki ilanların durumunu değiştirme yetkiniz yok.';
    end if;
    new.status_changed_at := now();
  end if;

  if new.status = 'sold' and new.listing_type <> 'sale' then
    raise exception 'sold_requires_sale' using errcode = 'P0001', hint = 'Yalnızca satılık ilanlar "Satıldı" olarak işaretlenebilir.';
  end if;
  if new.status = 'rented' and new.listing_type <> 'rent' then
    raise exception 'rented_requires_rent' using errcode = 'P0001', hint = 'Yalnızca kiralık ilanlar "Kiralandı" olarak işaretlenebilir.';
  end if;

  -- Yayın: yetki + kontrol listesi (uygulamadaki checklist ile aynı kurallar)
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    if v_actor is not null and not public.has_org_permission(new.organization_id, 'properties.publish') then
      raise exception 'publish_forbidden' using errcode = '42501',
        hint = 'İlanı yayınlama yetkiniz yok. "Onaya gönder" seçeneğini kullanın.';
    end if;
    if char_length(coalesce(new.title, '')) < 10 then v_missing := array_append(v_missing, 'title'); end if;
    if char_length(coalesce(new.description, '')) < 50 then v_missing := array_append(v_missing, 'description'); end if;
    if coalesce(new.price, 0) <= 0 then v_missing := array_append(v_missing, 'price'); end if;
    if new.city_id is null or new.district_id is null then v_missing := array_append(v_missing, 'location'); end if;
    if tg_op = 'UPDATE' and not exists (
      select 1 from public.media_assets m
       where m.property_id = new.id and m.status = 'ready'
    ) then
      v_missing := array_append(v_missing, 'photo');
    end if;
    if cardinality(v_missing) > 0 then
      raise exception 'publish_checklist' using errcode = 'P0001',
        detail = array_to_string(v_missing, ','),
        hint = 'Yayınlamadan önce eksik alanları tamamlayın.';
    end if;
    if new.published_at is null then
      new.published_at := now();
    end if;
  end if;

  -- "Fiyat düştü": önceki fiyat yalnız YAYINDAKİ ilanın AYNI para birimi ve ilan türünde gerçekten düşmesinde tutulur.
  -- Dayanak property_public_prices'tır: yalnız ziyaretçinin gördüğü fiyat dönemleri (v_cur: şu an yürürlükteki dönem).
  if tg_op = 'UPDATE' then
    v_was_public := old.status = 'published' and old.deleted_at is null;
    v_is_public := new.status = 'published' and new.deleted_at is null;
    v_price_edit := (new.price, new.currency, new.listing_type) is distinct from (old.price, old.currency, old.listing_type);

    if v_price_edit then
      if new.price is distinct from old.price and old.price is not null and new.price is not null then
        new.price_changed_at := now();
      end if;
      new.price_previous := null;
      new.price_previous_currency := null;
      new.price_dropped_at := null;
    end if;

    if v_was_public and (v_price_edit or not v_is_public) then
      select x.* into v_cur from public.property_public_prices x where x.property_id = new.id and x.ended_at is null;
      if v_cur.id is null then
        -- Yayında eklenmiş ilan (içe aktarım): ne zamandır bu fiyatta olduğu bilinmiyor
        insert into public.property_public_prices
          (property_id, price, currency, listing_type, source, previous_price, previous_currency, dropped_at)
        values (new.id, old.price, old.currency, old.listing_type, 'seed', old.price_previous, old.price_previous_currency, old.price_dropped_at)
        returning * into v_cur;
      end if;

      if v_cur.prev_id is not null and v_cur.started_at > now() - interval '1 hour' then
        -- 1 saat içinde yeniden değişen ya da yayından kaldırılan değer (otomatik kaydın ara değeri, yazım hatası) hiç olmamış sayılır: önceki dönem sürer
        delete from public.property_public_prices where id = v_cur.id;
        update public.property_public_prices set ended_at = null where id = v_cur.prev_id returning * into v_cur;
      end if;

      if v_is_public and (new.price, new.currency, new.listing_type) is not distinct from (v_cur.price, v_cur.currency, v_cur.listing_type) then
        -- Yanlış değer geri alındı: dönem de, varsa düşüşü de kendi tarihiyle sürer
        new.price_previous := v_cur.previous_price;
        new.price_previous_currency := v_cur.previous_currency;
        new.price_dropped_at := v_cur.dropped_at;
      else
        v_same := v_is_public and new.currency = v_cur.currency and new.listing_type = v_cur.listing_type;
        if v_same and new.price > 0 then
          -- Karşılaştırma fiyatı: son 30 günde yayında görülen EN DÜŞÜK fiyat; önce artırıp eski fiyata dönmek indirim olmaz
          select min(x.price),
                 bool_or(x.source <> 'history' and x.started_at >= v_cur.run_started_at
                         and coalesce(x.ended_at, now()) - x.started_at >= interval '24 hours')
            into v_reference, v_held
            from public.property_public_prices x
           where x.property_id = new.id and x.currency = new.currency and x.listing_type = new.listing_type
             and x.price > 0 -- boş ve 0 fiyat sitede "Fiyat için arayın"dır
             and coalesce(x.ended_at, now()) > now() - interval '30 days';
          -- Kesintisiz yayında 24 saat kalmış fiyat yoksa yalnız ilk 24 saatindeki yeni ilan karşılaştırılır: para birimi / tür
          -- geçişinde ilk değer çoğunlukla eski sayıdır; içe aktarılan ilanın geçmişi bilinmez
          v_known := new.published_at > now() - interval '24 hours' and not exists (
            select 1 from public.property_public_prices x
             where x.property_id = new.id
               and (x.source <> 'live' or x.currency <> new.currency or x.listing_type <> new.listing_type));
          if new.price < v_reference and (v_held or v_known) then
            new.price_previous := v_reference;
            new.price_previous_currency := new.currency;
            new.price_dropped_at := now();
          elsif new.price < v_cur.price and v_cur.previous_currency is not null then
            -- Yeni düşüş yazılamıyor ama fiyat daha da indi: bu kuralla yazılmış düşüş doğru kalır (eskisi doğrulanamaz)
            new.price_previous := v_cur.previous_price;
            new.price_previous_currency := v_cur.previous_currency;
            new.price_dropped_at := v_cur.dropped_at;
          end if;
        end if;
        update public.property_public_prices set ended_at = now() where id = v_cur.id;
        if v_is_public then
          insert into public.property_public_prices
            (property_id, price, currency, listing_type, prev_id, run_started_at, previous_price, previous_currency, dropped_at)
          values (new.id, new.price, new.currency, new.listing_type, v_cur.id, case when v_same then v_cur.run_started_at else now() end,
                  new.price_previous, new.price_previous_currency, new.price_dropped_at);
        end if;
        delete from public.property_public_prices where property_id = new.id and ended_at < now() - interval '90 days';
      end if;
    elsif v_is_public and not v_was_public then
      insert into public.property_public_prices (property_id, price, currency, listing_type, previous_price, previous_currency, dropped_at)
      values (new.id, new.price, new.currency, new.listing_type, new.price_previous, new.price_previous_currency, new.price_dropped_at);
    end if;
  end if;

  return new;
end;
$$;

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name = 'price_previous_currency') and to_regclass('public.property_public_prices') is not null)
     or not (exists (select 1 from pg_class c where c.oid = to_regclass('public.property_public_prices') and c.relrowsecurity) and not exists (select 1 from information_schema.role_table_grants g where g.table_schema = 'public' and g.table_name = 'property_public_prices' and g.grantee in ('anon', 'authenticated', 'PUBLIC')))
     or exists (select 1 from public.properties p where p.status = 'published' and p.deleted_at is null
                  and not exists (select 1 from public.property_public_prices x where x.property_id = p.id and x.ended_at is null))
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.properties_before_write()')) is distinct from '5901e4e2b6feded3e3679153cafdb8ec'
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.audit_changed_fields(jsonb,jsonb)')) is distinct from '9245575150c169ce99b81ec919c815a0'
     or not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.properties_before_write()') and p.prosecdef and p.proconfig @> array['search_path=""'])
     or (select count(*) from pg_trigger t where t.tgrelid = 'public.properties'::regclass and t.tgfoid = to_regprocedure('public.properties_before_write()') and t.tgenabled = 'O') <> 1 then
    raise exception 'KONTROL: sütun, tablo, yayındaki fiyat kayıtları, gövde özetleri ya da tetikleyici beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

select count(*) as ilan_sayisi, count(price_previous) as onceki_fiyatli from public.properties;
