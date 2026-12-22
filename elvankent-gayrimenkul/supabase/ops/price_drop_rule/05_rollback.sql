-- =============================================================================
-- Fiyat düşüşü kuralı (PD) — 5/5 GERİ DÖNÜŞ (20270614000006_price_drop_rule.sql'i geri alır)
--
-- properties_before_write 20260926000003, audit_changed_fields 20260926000006 tanımına BİREBİR döner; sütun ve tablo kaldırılır.
-- Kaybolan veri yalnız önceki fiyatın para birimi ve yayındaki fiyat dönemleridir (ilan, fiyat ve fiyat geçmişi değişmez). Dövizli
-- ilanda düşüş yeniden gösterilmez; ₺ ilanda uygulamanın dar kuralı geçerli kalır. Uygulamayı geri almak gerekmez.
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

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
begin
  if tg_op = 'INSERT' then
    if v_actor is not null then
      new.published_at := null;
      new.price_previous := null;
      new.price_changed_at := null;
      new.price_dropped_at := null;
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

  -- Fiyat değişimi: "Fiyat düştü" rozeti için önceki fiyat ve tarih
  if tg_op = 'UPDATE' and new.price is distinct from old.price and old.price is not null and new.price is not null then
    new.price_previous := old.price;
    new.price_changed_at := now();
    new.price_dropped_at := case
      when new.currency = old.currency and new.price < old.price then now()
      else null
    end;
  end if;

  return new;
end;
$$;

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
                     'price_dropped_at', 'price_previous', 'public_latitude', 'public_longitude',
                     'location_precision', 'floor_position', 'rooms_label');
$$;

alter table public.properties drop column if exists price_previous_currency;
drop table if exists public.property_public_prices;

do $kontrol$
begin
  if (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.properties_before_write()')) is distinct from 'bbb3199c1fa99a54aa10980485dcc616'
     or (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.audit_changed_fields(jsonb,jsonb)')) is distinct from '0130b41d5b602954f6d0e205c74e161c' then
    raise exception 'KONTROL: önceki tanımlar birebir kurulamadı; işlem geri alınıyor';
  end if;
end
$kontrol$;

notify pgrst, 'reload schema';
commit;
