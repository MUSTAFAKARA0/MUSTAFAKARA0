-- =============================================================================
-- İlana isteğe bağlı bilgiler ve satılan / kiralanan ilanın siteden kalkması (IA)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya uygulanmaz. Yayına sahibin yazılı onayı ve
-- supabase/ops/listing_fields/ betikleriyle alınır. Öteki bekleyen paketlere dayanmaz; sunum paketine (20270301000001, canlıda) dayanır.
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
-- 4) SUNUM: sunum bağlantısı ve paylaşılan koleksiyon da aynı işlevle denetler; günü dolan ilanın kimliği ve danışman notu dönmez.
--
-- Tekrar çalıştırılabilir.
--
-- GERİ DÖNÜŞ: (05_rollback.sql; yeni alanlardan biri doluysa ya da düzeltilmiş satış günü varsa DURUR. Üç sunum fonksiyonu önceki tanımına
-- birebir döner; gövdeleri yalnız 05'tedir)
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

-- Sunum bağlantısı ve paylaşılan koleksiyon aynı kuralı uygular: günü dolan ilan "yayında değil" sayılır, kimliği ve danışman notu dönmez,
-- görüntüleme yazılmaz. Danışman panelde kendi sunumunu tam görür (tablodan okur). Üç fonksiyonun imzası ve yetkisi değişmez.
create or replace function public.get_public_collection(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_col public.collections;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{32,64}$' then
    return jsonb_build_object('status', 'not_found');
  end if;

  select c.* into v_col
    from public.collections c
    join public.organizations o on o.id = c.organization_id and o.status = 'active'
   where c.token_hash = pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8'))
     and c.organization_id in (select public.active_org_ids());

  if v_col.id is null
     or not coalesce((select e.site_open from public.org_entitlement_core(v_col.organization_id) e), false)
     or not exists (select 1 from public.org_feature_set_core(v_col.organization_id) f where f.feature_key = 'crm.collections') then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_col.revoked_at is not null then
    return jsonb_build_object('status', 'revoked', 'organization_id', v_col.organization_id);
  end if;
  if v_col.expires_at is null or v_col.expires_at < now()
     or (v_col.legacy_grace_until is not null and v_col.legacy_grace_until < now()) then
    return jsonb_build_object('status', 'expired', 'organization_id', v_col.organization_id);
  end if;

  return jsonb_build_object(
    'status', 'ok',
    'organization_id', v_col.organization_id,
    'title', v_col.title,
    'message', v_col.message,
    'created_at', v_col.created_at,
    'expires_at', v_col.expires_at,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('property_id', i.property_id, 'note', i.note) order by i.sort_order, i.created_at)
        from public.collection_items i
        join public.properties p on p.id = i.property_id and p.organization_id = v_col.organization_id
       where i.collection_id = v_col.id
         and (p.status = 'published' or (p.status in ('sold', 'rented') and public.listing_closed_visible(p.closed_on, p.status_changed_at))) and p.deleted_at is null
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.get_public_collection(text) from public;
grant execute on function public.get_public_collection(text) to anon, authenticated;

create or replace function public._present_item_ok(p_collection uuid, p_org uuid, p_property uuid, p_must_be_live boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.collection_items i
      join public.properties p on p.id = i.property_id
     where i.collection_id = p_collection and i.property_id = p_property
       and p.organization_id = p_org and p.deleted_at is null
       and ((p_must_be_live and p.status = 'published') or (not p_must_be_live and (p.status = 'published' or (p.status in ('sold', 'rented') and public.listing_closed_visible(p.closed_on, p.status_changed_at)))))
  );
$$;
revoke all on function public._present_item_ok(uuid, uuid, uuid, boolean) from public, anon, authenticated, service_role;

create or replace function public.present_get(p_token text, p_visitor bytea)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_col public.collections;
begin
  select * into r from public._present_resolve(p_token, p_visitor);
  v_col := r.col;
  if r.status in ('revoked', 'expired') then
    return jsonb_build_object('status', r.status, 'organization_id', v_col.organization_id);
  elsif r.status <> 'ok' then
    return jsonb_build_object('status', r.status);
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'organization_id', v_col.organization_id,
    'title', v_col.title,
    'message', v_col.message,
    'created_at', v_col.created_at,
    'expires_at', v_col.expires_at,
    'agent_name', (select nullif(btrim(pr.full_name), '')
                     from public.profiles pr
                     join public.organization_members om on om.user_id = pr.id and om.organization_id = v_col.organization_id and om.status = 'active'
                    where pr.id = v_col.created_by),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'property_id', case when s.state = 'unavailable' then null else i.property_id end,
               'note', case when s.state = 'unavailable' then null else i.note end,
               'state', s.state,
               'reaction', case when s.state = 'unavailable' then null else f.reaction end)
             order by i.sort_order, i.created_at)
        from public.collection_items i
        join public.properties p on p.id = i.property_id and p.organization_id = v_col.organization_id and p.deleted_at is null
        cross join lateral (select case when p.status = 'published' then 'active'
                                        when p.status in ('sold', 'rented') and public.listing_closed_visible(p.closed_on, p.status_changed_at) then p.status::text
                                        else 'unavailable' end as state) s
        left join public.collection_feedback f on f.collection_id = i.collection_id and f.property_id = i.property_id
       where i.collection_id = v_col.id
    ), '[]'::jsonb),
    'removed', (select count(*)
                  from public.collection_items i
                  left join public.properties p on p.id = i.property_id and p.organization_id = v_col.organization_id
                 where i.collection_id = v_col.id and (p.id is null or p.deleted_at is not null))
  );
end;
$$;
revoke all on function public.present_get(text, bytea) from public, anon, authenticated;
grant execute on function public.present_get(text, bytea) to service_role;

notify pgrst, 'reload schema';
