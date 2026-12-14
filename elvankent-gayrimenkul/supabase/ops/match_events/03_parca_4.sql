-- P3-2 03 · PARÇA 4/6 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin if not exists (select 1 from pg_proc where proname = '_match_refresh_safe' and pronamespace = 'public'::regnamespace) then raise exception 'DUR: önce PARÇA 3 çalıştırılmalı'; end if; end $sira$;
-- İlan ve ilan özelliği: deyim düzeyi (toplu ekleme tek değerlendirme). Yalnız yayındaki / yayından çıkan ilanlar ve eşleşmeye
-- giren alanlar değişince değerlendirilir.
create or replace function public._match_refresh_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  -- Her dal yalnız o tetikleyicide tanımlı geçiş tablosunu kullanır (n_rows / o_rows)
  if tg_table_name = 'properties' and tg_op = 'INSERT' then
    for r in select n.organization_id as org, array_agg(n.id) as ids from n_rows n
              where n.status = 'published' and n.deleted_at is null group by n.organization_id order by n.organization_id loop
      perform public._match_refresh_safe(r.org, r.ids, null);
    end loop;
  elsif tg_table_name = 'properties' and tg_op = 'UPDATE' then
    for r in select n.organization_id as org, array_agg(n.id) as ids
               from n_rows n join o_rows o on o.id = n.id
              where (n.status = 'published' or o.status = 'published')
                and (n.status, n.deleted_at, n.price, n.currency, n.listing_type, n.category, n.property_type_id, n.city_id,
                     n.district_id, n.neighborhood_id, n.gross_m2, n.net_m2, n.room_count, n.living_room_count, n.organization_id)
                    is distinct from
                    (o.status, o.deleted_at, o.price, o.currency, o.listing_type, o.category, o.property_type_id, o.city_id,
                     o.district_id, o.neighborhood_id, o.gross_m2, o.net_m2, o.room_count, o.living_room_count, o.organization_id)
              group by n.organization_id order by n.organization_id loop
      perform public._match_refresh_safe(r.org, r.ids, null);
    end loop;
    -- Kurum değiştiren ilan (çok kurumlu üye): eski kurumdaki olaylar da yeniden değerlendirilir (pasife düşer)
    for r in select o.organization_id as org, array_agg(o.id) as ids
               from n_rows n join o_rows o on o.id = n.id
              where n.organization_id <> o.organization_id group by o.organization_id loop
      perform public._match_refresh_safe(r.org, r.ids, null);
    end loop;
  elsif tg_table_name = 'property_features' and tg_op = 'INSERT' then
    for r in select p.organization_id as org, array_agg(p.id) as ids from public.properties p
              where p.id in (select x.property_id from n_rows x) and p.status = 'published' group by p.organization_id loop
      perform public._match_refresh_safe(r.org, r.ids, null);
    end loop;
  elsif tg_table_name = 'property_features' and tg_op = 'DELETE' then
    for r in select p.organization_id as org, array_agg(p.id) as ids from public.properties p
              where p.id in (select x.property_id from o_rows x) and p.status = 'published' group by p.organization_id loop
      perform public._match_refresh_safe(r.org, r.ids, null);
    end loop;
  end if;
  return null;
end;
$$;
revoke all on function public._match_refresh_trg() from public, anon, authenticated, service_role;

-- Kriter ve kriter konumu: ERTELENMİŞ (commit anında) satır tetikleyicisi. Kriter kaydı satırı ve konumlarını ayrı deyimlerde
-- yazar; değerlendirme yazımın SONUNDA, kriterin son hâliyle bir kez yapılır (ara durumda "konum belirtilmemiş" sanılıp
-- yanlış olay / bildirim üretilmez). Aynı işlemde aynı kriter bir kez değerlendirilir (işlem yerel işaret).
create or replace function public._match_criteria_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_org uuid;
  v_done text;
  v_n integer;
begin
  -- Alan erişimi dallarda (tabloya göre NEW / OLD alanları farklı)
  if tg_table_name = 'search_criteria' then
    v_id := new.id;
  elsif tg_op = 'DELETE' then
    v_id := old.criteria_id;
  else
    v_id := new.criteria_id;
  end if;
  if v_id is null then
    return null;
  end if;
  v_done := coalesce(current_setting('karays.match_done', true), '');
  if position(v_id::text in v_done) > 0 then
    return null;
  end if;
  perform set_config('karays.match_done', left(v_done || ',' || v_id::text, 60000), true);
  -- İşlem başına en çok 200 kriter değerlendirilir (ilan tarafındaki sınırla aynı); fazlası ihtiyatla pasif + sayaç
  v_n := coalesce(nullif(current_setting('karays.match_crit_n', true), '')::int, 0) + 1;
  perform set_config('karays.match_crit_n', v_n::text, true);
  select c.organization_id into v_org from public.search_criteria c where c.id = v_id;
  if v_org is null then
    return null;
  end if;
  if v_n > 200 then
    update public.match_events me set state = 'stale', stale_at = now() where me.criteria_id = v_id and me.state = 'active';
    if v_n = 201 then
      insert into public.match_refresh_failures (organization_id, sqlstate) values (v_org, 'P3OVF');
    end if;
    return null;
  end if;
  perform public._match_refresh_safe(v_org, null, array[v_id]);
  return null;
end;
$$;
revoke all on function public._match_criteria_trg() from public, anon, authenticated, service_role;

-- Not: geçiş tablosu adları her tetikleyicide n_rows / o_rows; gövde yalnız tanımlı olanı kullanır (tg_op dalı).
-- PostgreSQL bir tetikleyicide geçiş tablosuyla tek olaya izin verir: olay başına ayrı tetikleyici.
drop trigger if exists zz_match_refresh_ins on public.properties;
create trigger zz_match_refresh_ins after insert on public.properties
  referencing new table as n_rows for each statement execute function public._match_refresh_trg();
drop trigger if exists zz_match_refresh_upd on public.properties;
create trigger zz_match_refresh_upd after update on public.properties
  referencing old table as o_rows new table as n_rows for each statement execute function public._match_refresh_trg();
drop trigger if exists zz_match_refresh_ins on public.property_features;
create trigger zz_match_refresh_ins after insert on public.property_features
  referencing new table as n_rows for each statement execute function public._match_refresh_trg();
drop trigger if exists zz_match_refresh_del on public.property_features;
create trigger zz_match_refresh_del after delete on public.property_features
  referencing old table as o_rows for each statement execute function public._match_refresh_trg();
drop trigger if exists zz_match_refresh_ins on public.search_criteria;
create constraint trigger zz_match_refresh_ins after insert on public.search_criteria
  deferrable initially deferred for each row execute function public._match_criteria_trg();
-- Yalnız eşleşmeye giren alanlar (başlık, not, öncelik, sürüm değişikliği yeniden değerlendirme yapmaz)
drop trigger if exists zz_match_refresh_upd on public.search_criteria;
create constraint trigger zz_match_refresh_upd after update on public.search_criteria
  deferrable initially deferred for each row
  when ((old.status, old.listing_type, old.category, old.property_type_ids, old.location_any, old.budget_min, old.budget_max,
         old.budget_any, old.currency, old.m2_min, old.m2_max, old.m2_any, old.room_counts, old.required_feature_ids,
         old.preferred_feature_ids, old.valid_until, old.customer_id)
        is distinct from
        (new.status, new.listing_type, new.category, new.property_type_ids, new.location_any, new.budget_min, new.budget_max,
         new.budget_any, new.currency, new.m2_min, new.m2_max, new.m2_any, new.room_counts, new.required_feature_ids,
         new.preferred_feature_ids, new.valid_until, new.customer_id))
  execute function public._match_criteria_trg();
drop trigger if exists zz_match_refresh_ins on public.search_criteria_locations;
create constraint trigger zz_match_refresh_ins after insert on public.search_criteria_locations
  deferrable initially deferred for each row execute function public._match_criteria_trg();
drop trigger if exists zz_match_refresh_del on public.search_criteria_locations;
create constraint trigger zz_match_refresh_del after delete on public.search_criteria_locations
  deferrable initially deferred for each row execute function public._match_criteria_trg();


commit;
select 'PARÇA 4/6 TAMAM' as durum;
