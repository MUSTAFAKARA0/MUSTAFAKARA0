-- =============================================================================
-- P5-1 · Talep Radar — bölgesel talep analizi SQL çekirdeği (DR)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya uygulanmaz. Yayına sahibin yazılı onayı ve
-- supabase/ops/demand_radar/ betikleriyle alınır. Ön koşul: SC (20261222000001_search_criteria.sql), AN
-- (20270115000002_crm_analytics.sql: _crm_an_window), CT (crm_local_date), FM (org_feature_set); 01 denetler.
--
-- Onay: sahip, "P5 kodlamasına başla" (16.12.2026); açık kararlarda plan varsayılanları (OD-1…OD-16). YENİ TABLO, GÖRÜNÜM,
-- POLİTİKA YOK; mevcut veri DEĞİŞMEZ. Yalnız okuma fonksiyonları, bir paket anahtarı ve eğilim için bir indeks
-- (search_criteria_events (organization_id, action, created_at)):
--
--   * Paket: analytics.demand (yeni anahtar) — Profesyonel ve Kurumsal. Başlangıç değişmez.
--   * crm_radar(org, filters)                          → anlık görünüm: üst kartlar, bölgeler (talep / arz / oran), konumsuz
--                                                        kovalar, profil (bütçe, tür, oda, özellik, m², kaynak)
--   * crm_radar_trend(org, from, to, as_of, filters)   → yeni talep ve karşılanan / iptal edilen kriterler zaman serisi
--   Bölümler TEK sorguda AYNI kümeden hesaplanır (kartlar, tablo, profil ve CSV aynı sayıyı gösterir).
--
-- Güvenlik:
--   * Hepsi SECURITY INVOKER, search_path = ''. Satırlar çağıranın RLS'inden geçer (search_criteria_read + crm_scope, P2-A
--     own / own_pool / all): danışman listede göremediği müşteriyi Radar'da da sayamaz. TANIMLAYICI (definer) YARDIMCI YOK.
--   * Kapı (_crm_radar_gate) her giriş noktasında ve iç küme fonksiyonunda: leads.read + analytics.read → yoksa forbidden;
--     okunur paket kümesinde analytics.demand yoksa feature_unavailable; askıdaki ofis subscription_suspended (kısıtlı okur).
--   * Kişisel veri YOK: çıktıda müşteri / kriter kimliği, ad, iletişim, kriter başlığı ve not bulunmaz; yalnız sayılar ve
--     yer / tür / özellik kimlikleri. Ziyaretçi (anon) ve PUBLIC çalıştıramaz.
--   * k-anonimlik (k = 5): HER sayı hücresinde (üst kartlar ve eğilim toplamları DAHİL) tekil müşteri 1–4 ise
--     {customers: null, criteria: null, suppressed: true}; 0 gösterilir. Gizlilik incelemesi: OD-4'teki "üst kartlar her zaman
--     gösterilir" kararı burada GEÇERSİZ (dar bir süzgeçle — ilçe, tek gün — bastırılmış hücre üst karttan okunabiliyordu).
--   * Kriter sayısı YALNIZ gerçek bölüntü hücrelerinde (bütçe, m², kaynak) ve anlık üst kartlarda döner; bunlar ikincil
--     bastırmayla korunur. Bölüntü OLMAYAN hücreler (bölgeler, üst bölge, konum kovaları, tür / oda / özellik listeleri ve
--     onların "fark etmez" / "belirtilmemiş" satırları) yalnız tekil müşteri sayısı döndürür {customers, suppressed}: kriter
--     kartından görünür kriter sayıları çıkarılarak bastırılmış bir hücrenin kriter sayısı bulunamaz. Konum kovaları
--     {location_any, location_unknown} çift olarak ele alınır: biri bastırılmışsa (sıfır olmayan) diğeri de bastırılır.
--   * Bütçe medyanı / %90: müşteri başına TEK değer (seçili kümede o müşterinin en yüksek üst sınırı; bir müşteri dağılımı
--     domine edemez); medyan yalnız tekil müşteri ≥ 5, %90 yalnız ≥ 10 ise döner; örneklem sayısı (n) çıktıda YOK.
--   * İkincil bastırma: gerçek bölüntülerde (her kriter tam bir hücrede: bütçe kovaları + yalnız alt sınır + fark etmez +
--     belirtilmemiş + diğer para birimleri; m² kovaları; kaynak; eğilim serisinin her ölçüsü) TEK hücre bastırılmışsa, toplamdan
--     çıkarılarak bulunamasın diye en küçük sıfır olmayan görünür hücre de bastırılır (eşitlikte ilk sıradaki). Çoklu seçim
--     listeleri (oda, tür, özellik) ve bölgeler bölüntü değildir (bir kriter birden çok hücrede): ikincil bastırma gerekmez.
--   * Kural fonksiyon çıktısındadır; arayüz ve CSV atlayamaz. Bastırılmış hücreler sıralamada sayıya göre DİZİLMEZ.
--   * Kabul edilen artıklar: (a) bir bölüntüde iki ya da daha çok bastırılmış hücrenin TOPLAMI (her biri ≥ 1) toplamdan
--     çıkarılabilir; tek tek değerleri bulunamaz. (b) Farklı süzgeçlerin farkı (ör. kategori boş ile konut; kapsam office ile
--     mine) bir alt kümenin müşteri sayısını sınırlayabilir. İkisi de yetki yükseltmesi DEĞİLDİR: fonksiyonlar çağıranın
--     RLS'iyle çalışır ve çağıran bu müşterileri listede zaten görür; k-anonimlik çıktı / CSV düzeyinde en aza indirmedir.
--     Kesin kriter sayısı kanalı (bölüntü dışı hücrelerde ve eğilimde kriter sayısı) kaldırılmıştır. (c) Eğilimde iki pencerenin
--     (ör. 5 hafta − 4 hafta) müşteri farkı son kovanın müşteri sayısını yalnız SINIRLAR (bir müşteri birden çok kovada olabilir).
--
-- Hesap kuralları (plan, "Ortak kurallar" ve M-01…M-17):
--   * Etkin kriter (R-ETKIN) = KARAYS Match'in cr kümesi + ARŞİV KURALI: durum active, geçerlilik boş ya da ≥ bugün (İstanbul),
--     müşteri silinmemiş / anonimleştirilmemiş / birleştirilmemiş VE arşivlenmemiş (customers.archived_at is null). Müşteri listesi
--     varsayılanı arşivlileri gizler; Radar'daki sayı listeyle uyuşsun diye arşivli müşterinin kriterleri HİÇBİR Radar çıktısında
--     (bölge tablosu, üst kartlar, profil, eğilim, karşılanmayan talep, en çok aranan ilan) sayılmaz ve k = 5 sınırı arşivli HARİÇ
--     sayıyla hesaplanır. (Match'in kendisi arşivli müşteriyi eşleştirmeyi sürdürür; Radar yalnız sayımda dışlar. Arşivden çıkarılan
--     müşteri yeniden sayılır.) Beklemedeki (on_hold) kriterler ayrı kartta sayılır; aynı kural onlara da uygulanır.
--   * Birim tekil müşteri (kriter ikincil). Bir müşteri birden çok hücrede olabilir: kırılım toplamları TOPLANMAZ.
--   * Kategori süzgeci: kategorisi belirtilmemiş kriter her kategoriyi kapsar (Match kuralı) ve seçili kategoride sayılır.
--   * Bölge: il görünümünde city_id; ilçe görünümünde yalnız district_id = B; mahalle görünümünde yalnız neighborhood_id = B.
--     Üst bölge geneli (ilçesi / mahallesi boş satır) ayrı satırdır, alt bölgelere dağıtılmaz. location_any ve konumsuz
--     kriterler bölge tablosuna girmez; ayrı kovadır (coğrafi süzgeçten bağımsız).
--   * Bütçe bantları yalnız TRY için sabittir (yarı açık [alt, üst)); TRY dışı seçili para biriminde tek açık bant [0, ∞)
--     (bölüntü eksiksiz kalır). Para birimleri ASLA toplanmaz.
--   * Arz: ofisin yayındaki, silinmemiş, aynı ilan türündeki (kategori seçildiyse aynı kategorideki) ilanları (RLS).
--   * Eğilim: kova ≤ 90 gün istenirse haftalık (ISO, Pazartesi), üstü aylık. Fark alma saldırısına karşı pencere KOVA
--     SINIRLARINA genişletilir (başlangıç kovanın ilk gününe, bitiş kovanın son gününe), genişletilmiş pencere en az 28 gün
--     olmalıdır (yoksa invalid_range). Yalnız TAMAMLANMIŞ kovalar raporlanır: as_of gününü içeren kova (ve sonrası) dışarıda
--     kalır (meta.complete_until = son tamamlanmış gün; hiç tamamlanmış kova yoksa invalid_range). Böylece aynı kova içinde as_of
--     değişse sonuç değişmez; kova sınırını geçince yalnız BÜTÜN bir kova eklenir (gün düzeyi fark alınamaz). Eğilim hücreleri ve
--     dönem toplamları yalnız tekil müşteri döndürür (kriter sayısı yok); seri ikincil bastırmayla korunur. İstenen aralık önce
--     _crm_an_window ile denetlenir (en çok 366 gün, ters, gelecek as_of).
--     Pencere [genişletilmiş başlangıç 00:00, min(bitiş+1, as_of kovasının başı) 00:00) İstanbul. Konum, ilan türü ve kategori kriterin
--     1. sürüm görüntüsünden (created olayı). Karşılanan / iptal: pencerede kriter başına SON durum olayı; anonimleştirme
--     iptali (anonymized olayı) sayılmaz; as_of sonrası olay sayılmaz.
--     Silinmiş (deleted_at) ve arşivli (archived_at) müşterinin kriterleri eğilimde de sayılmaz (anlık görünümle tutarlı); anonimleştirilmiş müşteri
--     geçmişte KALIR (OD-14). Birleştirmede kriterler (ve geçmişleri) tutulan müşteriye taşınır: eğilimde tutulan müşteriye
--     sayılır (tekil müşteri sayısı birleştirme sonrası durumu yansıtır); kapsam (mine) güncel sorumluya göredir.
--
-- Tekrar çalıştırılabilir.
--
-- GERİ DÖNÜŞ: (demand_radar/05_rollback.sql; ofise özel analytics.demand hakkı verilmişse DURUR)
--   drop function if exists public.crm_radar_trend(uuid, date, date, timestamptz, jsonb);
--   drop function if exists public.crm_radar(uuid, jsonb);
--   drop function if exists public._crm_radar_active(uuid, public.listing_type, public.property_category, boolean);
--   drop function if exists public._crm_radar_filters(jsonb);
--   drop function if exists public._crm_radar_partition(jsonb);
--   drop function if exists public._crm_radar_secondary(jsonb);
--   drop function if exists public._crm_radar_stats(numeric[], uuid[]);
--   drop function if exists public._crm_radar_bands(numeric[], numeric[], uuid[]);
--   drop function if exists public._crm_radar_items(text, integer[], uuid[]);
--   drop function if exists public._crm_radar_count(bigint);
--   drop function if exists public._crm_radar_cell(bigint, bigint);
--   drop function if exists public._crm_radar_gate(uuid);
--   drop index if exists public.search_criteria_events_org_action_idx;
--   delete from public.plan_features where feature_key = 'analytics.demand' and plan_id in ('profesyonel', 'kurumsal');
--   delete from public.feature_catalog where key = 'analytics.demand';
-- =============================================================================

-- -----------------------------------------------------------------------------
-- (1) Paket hakkı (OD-1: Profesyonel + Kurumsal)
-- -----------------------------------------------------------------------------
insert into public.feature_catalog (key, label, kind) values
  ('analytics.demand', 'Talep Radar: bölgesel talep analizi', 'plan')
on conflict (key) do nothing;

insert into public.plan_features (plan_id, feature_key)
select m.plan_id, m.feature_key
  from (values ('profesyonel', 'analytics.demand'), ('kurumsal', 'analytics.demand')) as m (plan_id, feature_key)
  join public.plans p on p.id = m.plan_id
on conflict (plan_id, feature_key) do nothing;

-- -----------------------------------------------------------------------------
-- (2) Eğilim indeksi: pencere taraması (kurum + olay türü + zaman). Kısa SHARE kilidi; runbook lock_timeout 3 sn.
-- -----------------------------------------------------------------------------
create index if not exists search_criteria_events_org_action_idx on public.search_criteria_events (organization_id, action, created_at);

-- -----------------------------------------------------------------------------
-- (3) Yardımcılar
-- -----------------------------------------------------------------------------
-- Erişim kapısı. Hata kodları: forbidden (izin), feature_unavailable (paket), subscription_suspended (askı)
create or replace function public._crm_radar_gate(p_org uuid)
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_org is null or not public.has_org_permission(p_org, 'leads.read') or not public.has_org_permission(p_org, 'analytics.read') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.org_feature_set(p_org) f where f.feature_key = 'analytics.demand') then
    raise exception 'feature_unavailable' using errcode = 'P0001', hint = 'Talep Radar paketinizde bulunmuyor.';
  end if;
  -- Askıdaki ofis: kapalı. Kısıtlı (ek süre sonrası) ofis okuyabilir (OD-8).
  if coalesce((select e.phase from public.org_entitlement(p_org) e), 'suspended') = 'suspended' then
    raise exception 'subscription_suspended' using errcode = 'P0001', hint = 'Abonelik askıda: Talep Radar kapalı.';
  end if;
end;
$$;
revoke all on function public._crm_radar_gate(uuid) from public, anon;
grant execute on function public._crm_radar_gate(uuid) to authenticated;

-- k-anonim hücre: tekil müşteri 1–4 → bastırılır (kriter sayısı da); 0 gösterilir
create or replace function public._crm_radar_cell(p_customers bigint, p_criteria bigint)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when coalesce(p_customers, 0) between 1 and 4
              then jsonb_build_object('customers', null, 'criteria', null, 'suppressed', true)
              else jsonb_build_object('customers', coalesce(p_customers, 0), 'criteria', coalesce(p_criteria, 0), 'suppressed', false) end;
$$;
revoke all on function public._crm_radar_cell(bigint, bigint) from public, anon;
grant execute on function public._crm_radar_cell(bigint, bigint) to authenticated;

-- Bölüntü dışı hücre: yalnız tekil müşteri (kriter sayısı YOK), 1–4 bastırılır
create or replace function public._crm_radar_count(p_customers bigint)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when coalesce(p_customers, 0) between 1 and 4 then jsonb_build_object('customers', null, 'suppressed', true)
              else jsonb_build_object('customers', coalesce(p_customers, 0), 'suppressed', false) end;
$$;
revoke all on function public._crm_radar_count(bigint) from public, anon;
grant execute on function public._crm_radar_count(bigint) to authenticated;

-- Sabit bantlar (yarı açık [alt, üst), son bant üstü açık): değer ve müşteri dizileri AYNI sırada (tek toplamadan)
create or replace function public._crm_radar_bands(p_bounds numeric[], p_vals numeric[], p_customers uuid[])
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_agg(jsonb_build_object('min', b.lo, 'max', b.hi) || public._crm_radar_cell(
           (select count(distinct v.c) from unnest(p_vals, p_customers) as v (x, c) where v.x >= b.lo and (b.hi is null or v.x < b.hi)),
           (select count(*) from unnest(p_vals, p_customers) as v (x, c) where v.x >= b.lo and (b.hi is null or v.x < b.hi)))
         order by b.i)
    from (select i, p_bounds[i] as lo, p_bounds[i + 1] as hi from generate_subscripts(p_bounds, 1) as i) b;
$$;
revoke all on function public._crm_radar_bands(numeric[], numeric[], uuid[]) from public, anon;
grant execute on function public._crm_radar_bands(numeric[], numeric[], uuid[]) to authenticated;

-- Kimlik kırılımı (tür, oda, özellik; bölüntü değil): (kimlik, müşteri) çiftleri → kimliğe göre sıralı müşteri hücreleri
create or replace function public._crm_radar_items(p_key text, p_ids integer[], p_customers uuid[])
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(p_key, t.id) || public._crm_radar_count(t.cu) order by t.id), '[]'::jsonb)
    from (select v.id, count(distinct v.c) as cu from unnest(p_ids, p_customers) as v (id, c) group by v.id) t;
$$;
revoke all on function public._crm_radar_items(text, integer[], uuid[]) from public, anon;
grant execute on function public._crm_radar_items(text, integer[], uuid[]) to authenticated;

-- Bütçe istatistiği (M-06): çağıran müşteri başına tek değer verir; medyan yalnız tekil müşteri ≥ 5, %90 yalnız ≥ 10; n döndürülmez
create or replace function public._crm_radar_stats(p_vals numeric[], p_customers uuid[])
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'median', case when count(distinct v.c) >= 5 then round(percentile_cont(0.5) within group (order by v.x)::numeric, 2) end,
    'p90', case when count(distinct v.c) >= 10 then round(percentile_cont(0.9) within group (order by v.x)::numeric, 2) end)
    from unnest(p_vals, p_customers) as v (x, c);
$$;
revoke all on function public._crm_radar_stats(numeric[], uuid[]) from public, anon;
grant execute on function public._crm_radar_stats(numeric[], uuid[]) to authenticated;

-- İkincil bastırma (bölüntü = hücre dizisi; "insufficient" satırı da bastırılmış sayılır): TEK hücre bastırılmışsa en küçük
-- sıfır olmayan görünür hücre de bastırılır (müşteri sayısı ↑, sonra dizideki sıra ↑ — deterministik)
create or replace function public._crm_radar_secondary(p_cells jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  with c as (
    select t.x, t.i, coalesce((t.x ->> 'suppressed')::boolean, false) or coalesce((t.x ->> 'insufficient')::boolean, false) as hid,
           (t.x ->> 'customers')::bigint as cu
      from jsonb_array_elements(coalesce(p_cells, '[]'::jsonb)) with ordinality as t (x, i)
  ),
  tgt as (
    select c.i from c where not c.hid and c.cu > 0 and (select count(*) from c where c.hid) = 1 order by c.cu, c.i limit 1
  )
  select coalesce(jsonb_agg(case when c.i in (select tgt.i from tgt)
                                 then c.x || jsonb_build_object('customers', null, 'suppressed', true)
                                          || case when c.x ? 'criteria' then '{"criteria": null}'::jsonb else '{}'::jsonb end else c.x end
                            order by c.i), '[]'::jsonb)
    from c;
$$;
revoke all on function public._crm_radar_secondary(jsonb) from public, anon;
grant execute on function public._crm_radar_secondary(jsonb) to authenticated;

-- Bölüntü nesnesi: değeri hücre olan anahtarlar ve hücre dizileri (bands, other_currencies) tek bölüntü olarak ele alınır;
-- diğer anahtarlar (currency, stats) dokunulmadan kalır
create or replace function public._crm_radar_partition(p jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  with flat as (
    select e.key, 0::bigint as idx, e.value as x from jsonb_each(p) e
     where jsonb_typeof(e.value) = 'object' and (e.value ? 'suppressed' or e.value ? 'insufficient')
    union all
    select e.key, a.i, a.x
      from jsonb_each(p) e, jsonb_array_elements(case when jsonb_typeof(e.value) = 'array' then e.value else '[]'::jsonb end) with ordinality as a (x, i)
  ),
  num as (select f.*, row_number() over (order by f.key, f.idx) as n from flat f),
  sec as (select public._crm_radar_secondary(jsonb_agg(num.x order by num.n)) as arr from num),
  out as (select num.key, num.idx, (select sec.arr -> (num.n::int - 1) from sec) as x from num)
  select p || coalesce((select jsonb_object_agg(g.key, g.v) from (
             select o.key, case when max(o.idx) = 0 then (array_agg(o.x))[1] else jsonb_agg(o.x order by o.idx) end as v
               from out o group by o.key) g), '{}'::jsonb);
$$;
revoke all on function public._crm_radar_partition(jsonb) from public, anon;
grant execute on function public._crm_radar_partition(jsonb) to authenticated;

-- Süzgeç JSON'u: bilinmeyen anahtar ve geçersiz değer → invalid_filter. listing_type zorunlu (sale | rent).
-- Görünüm düzeyi: süzgeçsiz il; city_id → ilçe; district_id → mahalle (il ilçeden çözülür; verilen il ile tutarlı olmalı).
create or replace function public._crm_radar_filters(p_filters jsonb,
  out listing_type public.listing_type, out category public.property_category, out city_id integer, out district_id integer,
  out currency text, out mine boolean, out level text)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  f jsonb := coalesce(p_filters, '{}'::jsonb);
  k text;
  v_city integer;
begin
  if jsonb_typeof(f) <> 'object' then
    raise exception 'invalid_filter' using errcode = '22023', hint = 'Süzgeç bir nesne olmalı.';
  end if;
  for k in select jsonb_object_keys(f) loop
    if k not in ('listing_type', 'category', 'city_id', 'district_id', 'currency', 'scope') then
      raise exception 'invalid_filter' using errcode = '22023', hint = 'Bilinmeyen süzgeç: ' || k;
    end if;
  end loop;
  begin
    listing_type := (f ->> 'listing_type')::public.listing_type;
    category := (f ->> 'category')::public.property_category;
    city_id := (f ->> 'city_id')::integer;
    district_id := (f ->> 'district_id')::integer;
  exception when invalid_text_representation or numeric_value_out_of_range or cannot_coerce or invalid_parameter_value then
    raise exception 'invalid_filter' using errcode = '22023', hint = 'Geçersiz süzgeç değeri.';
  end;
  if listing_type is null then
    raise exception 'invalid_filter' using errcode = '22023', hint = 'Satılık ya da kiralık seçin.';
  end if;
  currency := coalesce(f ->> 'currency', 'TRY');
  if currency not in ('TRY', 'USD', 'EUR', 'GBP') then
    raise exception 'invalid_filter' using errcode = '22023', hint = 'Geçersiz para birimi.';
  end if;
  if coalesce(f ->> 'scope', 'office') not in ('office', 'mine') then
    raise exception 'invalid_filter' using errcode = '22023', hint = 'Kapsam office ya da mine olmalı.';
  end if;
  mine := coalesce(f ->> 'scope', 'office') = 'mine';
  if district_id is not null then
    select d.city_id into v_city from public.districts d where d.id = district_id;
    if v_city is null or (city_id is not null and city_id <> v_city) then
      raise exception 'invalid_filter' using errcode = '22023', hint = 'İlçe seçilen ile ait değil.';
    end if;
    city_id := v_city;
  elsif city_id is not null and not exists (select 1 from public.cities c where c.id = city_id) then
    raise exception 'invalid_filter' using errcode = '22023', hint = 'Geçersiz il.';
  end if;
  level := case when district_id is not null then 'neighborhood' when city_id is not null then 'district' else 'city' end;
end;
$$;
revoke all on function public._crm_radar_filters(jsonb) from public, anon;
grant execute on function public._crm_radar_filters(jsonb) to authenticated;

-- Etkin kriter kümesi (R-ETKIN = KARAYS Match cr kümesi) + ilan türü / kategori / kapsam. İç fonksiyon da istemciden
-- çağrılabilir (invoker zinciri authenticated çalıştırma hakkı ister): kapı her çağrıda uygulanır.
create or replace function public._crm_radar_active(p_org uuid, p_listing_type public.listing_type, p_category public.property_category, p_mine boolean)
returns table (
  criteria_id uuid,
  customer_id uuid,
  category public.property_category,
  property_type_ids integer[],
  location_any boolean,
  budget_min numeric,
  budget_max numeric,
  currency text,
  budget_any boolean,
  m2_min integer,
  m2_max integer,
  m2_any boolean,
  room_counts smallint[],
  required_feature_ids integer[],
  preferred_feature_ids integer[],
  source text
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform public._crm_radar_gate(p_org);
  return query
  with cr as (
    select c.*
      from public.search_criteria c
      join public.customers cu on cu.id = c.customer_id
     where c.organization_id = p_org
       and c.status = 'active'
       and (c.valid_until is null or c.valid_until >= public.crm_local_date(now()))
       and cu.deleted_at is null and cu.anonymized_at is null and cu.merged_into is null and cu.archived_at is null
       and c.listing_type = p_listing_type
       and (p_category is null or c.category is null or c.category = p_category)
       and (not coalesce(p_mine, false) or cu.assigned_to = (select auth.uid()))
  )
  select cr.id, cr.customer_id, cr.category, cr.property_type_ids, cr.location_any, cr.budget_min, cr.budget_max, cr.currency,
         cr.budget_any, cr.m2_min, cr.m2_max, cr.m2_any, cr.room_counts, cr.required_feature_ids, cr.preferred_feature_ids, cr.source
    from cr;
end;
$$;
revoke all on function public._crm_radar_active(uuid, public.listing_type, public.property_category, boolean) from public, anon;
grant execute on function public._crm_radar_active(uuid, public.listing_type, public.property_category, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- (4) Anlık görünüm
-- -----------------------------------------------------------------------------
-- base: etkin küme · loc: konumları · s: seçili coğrafya (profil ve üst kartlar) · dem / up_dem: bölge ve üst bölge talebi
-- (M-03, M-04a) · sup_g: arz (M-12; rid boş = alt bölgesi belirtilmemiş ilan) · bud / m2k / konut: profil (M-05…M-11).
-- Bantlar OD-7 (yalnız TRY; diğerinde tek açık bant). Konumsuz kovalar (M-04b/c) coğrafi süzgeçten bağımsız ve çift. Sonda ikincil bastırma.
create or replace function public.crm_radar(p_org uuid, p_filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  f record;
  v_today date := public.crm_local_date(now());
  v_budget numeric[];
  v_m2 numeric[] := array[0, 75, 100, 150, 200, 300];
  r jsonb;
begin
  perform public._crm_radar_gate(p_org);
  select * into f from public._crm_radar_filters(p_filters);
  v_budget := case when f.currency <> 'TRY' then array[0]::numeric[]
                   when f.listing_type = 'sale' then array[0, 2000000, 4000000, 6000000, 10000000, 20000000]::numeric[]
                   else array[0, 15000, 25000, 40000, 60000]::numeric[] end;

  with base as materialized (
    select * from public._crm_radar_active(p_org, f.listing_type, f.category, f.mine)
  ),
  loc as materialized (
    select l.criteria_id, b.customer_id, l.city_id, l.district_id, l.neighborhood_id
      from public.search_criteria_locations l
      join base b on b.criteria_id = l.criteria_id
     where l.organization_id = p_org
  ),
  s as materialized (
    select b.* from base b
     where f.city_id is null
        or exists (select 1 from loc where loc.criteria_id = b.criteria_id and loc.city_id = f.city_id
                     and (f.district_id is null or loc.district_id = f.district_id))
  ),
  on_hold as (
    select c.id, c.customer_id
      from public.search_criteria c
      join public.customers cu on cu.id = c.customer_id
     where c.organization_id = p_org
       and c.status = 'on_hold'
       and (c.valid_until is null or c.valid_until >= v_today)
       and cu.deleted_at is null and cu.anonymized_at is null and cu.merged_into is null and cu.archived_at is null
       and c.listing_type = f.listing_type
       and (f.category is null or c.category is null or c.category = f.category)
       and (not f.mine or cu.assigned_to = (select auth.uid()))
       and (f.city_id is null or exists (select 1 from public.search_criteria_locations l where l.criteria_id = c.id and l.city_id = f.city_id
                                           and (f.district_id is null or l.district_id = f.district_id)))
  ),
  dem as (
    select case f.level when 'city' then loc.city_id when 'district' then loc.district_id else loc.neighborhood_id end as rid,
           count(distinct loc.customer_id) as cu
      from loc
     where case f.level when 'city' then true
                        when 'district' then loc.city_id = f.city_id and loc.district_id is not null
                        else loc.district_id = f.district_id and loc.neighborhood_id is not null end
     group by 1
  ),
  up_dem as (
    select count(distinct loc.customer_id) as cu
      from loc
     where case f.level when 'district' then loc.city_id = f.city_id and loc.district_id is null
                        when 'neighborhood' then loc.district_id = f.district_id and loc.neighborhood_id is null
                        else false end
  ),
  sup_g as (
    select case f.level when 'city' then p.city_id when 'district' then p.district_id else p.neighborhood_id end as rid, count(*) as n
      from public.properties p
     where p.organization_id = p_org and p.status = 'published' and p.deleted_at is null
       and p.listing_type = f.listing_type and (f.category is null or p.category = f.category)
       and (f.city_id is null or p.city_id = f.city_id) and (f.district_id is null or p.district_id = f.district_id)
     group by 1
  ),
  reg as (
    select coalesce(d.rid, s2.rid) as rid, coalesce(d.cu, 0) as cu, coalesce(s2.n, 0) as supply
      from dem d full join (select * from sup_g where rid is not null) s2 on s2.rid = d.rid
  ),
  reg_named as (
    select reg.*, case f.level when 'city' then (select c.name from public.cities c where c.id = reg.rid)
                               when 'district' then (select d.name from public.districts d where d.id = reg.rid)
                               else (select n.name from public.neighborhoods n where n.id = reg.rid) end as name,
           reg.cu between 1 and 4 as hidden
      from reg
  ),
  bud as (
    select s.customer_id, s.criteria_id, s.currency, s.budget_max,
           case when s.budget_any then 'any' when s.budget_max is null and s.budget_min is null then 'unspecified'
                when s.budget_max is not null then 'max' else 'min_only' end as kind
      from s
  ),
  oth as (select * from bud x where x.kind in ('max', 'min_only') and x.currency <> f.currency),
  m2k as (
    select s.customer_id, s.criteria_id, s.m2_max,
           case when s.m2_any then 'any' when s.m2_max is null and s.m2_min is null then 'unspecified'
                when s.m2_max is not null then 'max' else 'min_only' end as kind
      from s
  ),
  konut as (select * from s where s.category = 'konut' and (f.category is null or f.category = 'konut'))
  select jsonb_build_object(
    'meta', jsonb_build_object(
      'as_of', now(),
      'today', v_today,
      'data_since', (select min(c.created_at) from public.search_criteria c where c.organization_id = p_org),
      'scope', case when f.mine then 'mine' else 'office' end,
      'k', 5,
      'level', f.level,
      'filters', jsonb_build_object('listing_type', f.listing_type, 'category', f.category, 'city_id', f.city_id,
                                    'district_id', f.district_id, 'currency', f.currency)
    ),
    'totals', (select public._crm_radar_cell(count(distinct s.customer_id), count(*)) from s)
              || jsonb_build_object('on_hold', (select public._crm_radar_cell(count(distinct h.customer_id), count(*)) from on_hold h)),
    'regions', coalesce((
      select jsonb_agg(jsonb_build_object('id', g.rid, 'name', g.name, 'supply', g.supply,
               'demand_supply', case when g.hidden or g.supply = 0 then null else round(g.cu::numeric / g.supply, 2) end,
               'no_supply', g.supply = 0) || public._crm_radar_count(g.cu)
             order by g.hidden, case when g.hidden then null else g.cu end desc nulls last, g.supply desc, g.name, g.rid)
        from reg_named g where g.rid is not null), '[]'::jsonb),
    'upper', case when f.level = 'city' then null else (
      select jsonb_build_object('level', case f.level when 'district' then 'city' else 'district' end,
               'id', case f.level when 'district' then f.city_id else f.district_id end,
               'name', case f.level when 'district' then (select c.name from public.cities c where c.id = f.city_id)
                                    else (select d.name from public.districts d where d.id = f.district_id) end,
               'supply_unspecified', (select count(*) from sup_g where sup_g.rid is null))
             || public._crm_radar_count(u.cu)
        from up_dem u) end,
    'buckets', jsonb_build_object(
      'location_any', (select public._crm_radar_count(count(distinct b.customer_id)) from base b where b.location_any),
      'location_unknown', (select public._crm_radar_count(count(distinct b.customer_id)) from base b
                            where not b.location_any and not exists (select 1 from loc where loc.criteria_id = b.criteria_id))
    ),
    'profile', jsonb_build_object(
      'budget', jsonb_build_object(
        'currency', f.currency,
        'bands', (select public._crm_radar_bands(v_budget, array_agg(x.budget_max), array_agg(x.customer_id)) from bud x where x.kind = 'max' and x.currency = f.currency),
        'min_only', (select public._crm_radar_cell(count(distinct x.customer_id), count(*)) from bud x where x.kind = 'min_only' and x.currency = f.currency),
        'any', (select public._crm_radar_cell(count(distinct x.customer_id), count(*)) from bud x where x.kind = 'any'),
        'unspecified', (select public._crm_radar_cell(count(distinct x.customer_id), count(*)) from bud x where x.kind = 'unspecified'),
        'other_currencies', case
          when (select count(distinct o.customer_id) from oth o) = 0 then '[]'::jsonb
          when (select count(distinct o.customer_id) from oth o) < 5 then jsonb_build_array(jsonb_build_object('currency', null, 'insufficient', true))
          else (select jsonb_agg(jsonb_build_object('currency', o.currency, 'insufficient', false) || public._crm_radar_cell(o.cu, o.cr) order by o.currency)
                  from (select o.currency, count(distinct o.customer_id) as cu, count(*) as cr from oth o group by 1) o) end,
        'stats', (select public._crm_radar_stats(array_agg(t.v), array_agg(t.c))
                    from (select x.customer_id as c, max(x.budget_max) as v from bud x where x.kind = 'max' and x.currency = f.currency group by 1) t)
      ),
      'property_types', jsonb_build_object(
        'items', (select public._crm_radar_items('id', array_agg(u.id), array_agg(s.customer_id)) from s, unnest(s.property_type_ids) as u (id)),
        'any', (select public._crm_radar_count(count(distinct s.customer_id)) from s where cardinality(s.property_type_ids) = 0),
        'unspecified', (select public._crm_radar_count(count(distinct s.customer_id)) from s where s.property_type_ids is null)
      ),
      'rooms', case when f.category is not null and f.category <> 'konut' then null else jsonb_build_object(
        'items', (select public._crm_radar_items('rooms', array_agg(u.n::integer), array_agg(k.customer_id)) from konut k, unnest(k.room_counts) as u (n)),
        'any', (select public._crm_radar_count(count(distinct k.customer_id)) from konut k where cardinality(k.room_counts) = 0),
        'unspecified', (select public._crm_radar_count(count(distinct k.customer_id)) from konut k where k.room_counts is null)
      ) end,
      'features', jsonb_build_object(
        'required', (select public._crm_radar_items('id', array_agg(u.id), array_agg(s.customer_id)) from s, unnest(s.required_feature_ids) as u (id)),
        'preferred', (select public._crm_radar_items('id', array_agg(u.id), array_agg(s.customer_id)) from s, unnest(s.preferred_feature_ids) as u (id))
      ),
      'm2', jsonb_build_object(
        'bands', (select public._crm_radar_bands(v_m2, array_agg(x.m2_max::numeric), array_agg(x.customer_id)) from m2k x where x.kind = 'max'),
        'min_only', (select public._crm_radar_cell(count(distinct x.customer_id), count(*)) from m2k x where x.kind = 'min_only'),
        'any', (select public._crm_radar_cell(count(distinct x.customer_id), count(*)) from m2k x where x.kind = 'any'),
        'unspecified', (select public._crm_radar_cell(count(distinct x.customer_id), count(*)) from m2k x where x.kind = 'unspecified')
      ),
      'sources', (select jsonb_object_agg(src.k, (select public._crm_radar_cell(count(distinct s.customer_id), count(*)) from s where s.source = src.k))
                    from unnest(array['panel', 'web', 'lead']) as src (k))
    )
  ) into r;
  r := jsonb_set(r, '{profile,budget}', public._crm_radar_partition(r #> '{profile,budget}'));
  r := jsonb_set(r, '{profile,m2}', public._crm_radar_partition(r #> '{profile,m2}'));
  r := jsonb_set(r, '{profile,sources}', public._crm_radar_partition(r #> '{profile,sources}'));
  r := jsonb_set(r, '{buckets}', public._crm_radar_partition(r -> 'buckets'));
  return r;
end;
$$;
revoke all on function public.crm_radar(uuid, jsonb) from public, anon;
grant execute on function public.crm_radar(uuid, jsonb) to authenticated;

-- -----------------------------------------------------------------------------
-- (5) Eğilim (M-16 yeni talep, M-17 karşılanan / iptal)
-- -----------------------------------------------------------------------------
create or replace function public.crm_radar_trend(p_org uuid, p_from date, p_to date, p_as_of timestamptz, p_filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  w record;
  f record;
  v_uid uuid := (select auth.uid());
  v_unit text;
  v_step interval;
  v_from date;
  v_to date;
  v_start timestamptz;
  v_end timestamptz;
  v_cur date;
  m text;
  v jsonb;
  r jsonb;
begin
  perform public._crm_radar_gate(p_org);
  -- Ortak pencere ve aralık denetimi (analytics.read + paket + en çok 366 gün, ters aralık, gelecek as_of → invalid_range)
  select * into w from public._crm_an_window(p_org, p_from, p_to, p_as_of, 'analytics.demand');
  select * into f from public._crm_radar_filters(p_filters);
  v_unit := case when p_to - p_from + 1 <= 90 then 'week' else 'month' end;
  v_step := case v_unit when 'week' then interval '1 week' else interval '1 month' end;
  -- Fark alma koruması: kova sınırlarına genişlet, en az 28 gün; yalnız TAMAMLANMIŞ kovalar (as_of gününü içeren kova ve
  -- sonrası raporlanmaz)
  v_from := date_trunc(v_unit, p_from::timestamp)::date;
  v_to := (date_trunc(v_unit, p_to::timestamp) + v_step)::date - 1;
  if v_to - v_from + 1 < 28 then
    raise exception 'invalid_range' using errcode = '22023', hint = 'Eğilim penceresi en az 28 gün (dört hafta) olmalı.';
  end if;
  v_start := v_from::timestamp at time zone 'Europe/Istanbul';
  v_cur := date_trunc(v_unit, public.crm_local_date(p_as_of)::timestamp)::date;
  v_end := least((v_to + 1)::timestamp at time zone 'Europe/Istanbul', v_cur::timestamp at time zone 'Europe/Istanbul');
  if v_end <= v_start then
    raise exception 'invalid_range' using errcode = '22023', hint = 'Pencerede henüz tamamlanmış dönem yok.';
  end if;

  -- Pencere olayları (indeks: organization_id, action, created_at) + kriterin 1. sürüm görüntüsü (konum, ilan türü, kategori);
  -- müşteri ve kapsam GÜNCEL kayıttan (RLS); silinmiş ve arşivli müşteri hariç
  with ev as materialized (
    select e.id, e.criteria_id, e.action, e.created_at, e.snapshot ->> 'status' as status, s.customer_id,
           date_trunc(v_unit, public.crm_local_date(e.created_at)::timestamp)::date as b
      from public.search_criteria_events e
      join public.search_criteria_events v1 on v1.criteria_id = e.criteria_id and v1.version = 1 and v1.action = 'created'
      join public.search_criteria s on s.id = e.criteria_id
      join public.customers cu on cu.id = s.customer_id
     where e.organization_id = p_org and e.action in ('created', 'status') and e.created_at >= v_start and e.created_at < v_end
       and cu.deleted_at is null and cu.archived_at is null
       and v1.snapshot ->> 'listing_type' = f.listing_type::text
       and (f.category is null or v1.snapshot ->> 'category' is null or v1.snapshot ->> 'category' = f.category::text)
       and (not f.mine or cu.assigned_to = v_uid)
       and (f.city_id is null or exists (
             select 1 from jsonb_array_elements(case when jsonb_typeof(v1.snapshot -> 'locations') = 'array' then v1.snapshot -> 'locations' else '[]'::jsonb end) x
              where (x ->> 'city_id')::integer = f.city_id and (f.district_id is null or (x ->> 'district_id')::integer = f.district_id)))
  ),
  created as (select * from ev where ev.action = 'created'),
  closed as (
    select * from (select distinct on (ev.criteria_id) ev.* from ev where ev.action = 'status' order by ev.criteria_id, ev.created_at desc, ev.id desc) x
     where x.status in ('fulfilled', 'cancelled')
  ),
  buckets as (
    select g::date as b
      from generate_series(v_from::timestamp, v_to::timestamp, v_step) g
     where g < v_cur
  )
  select jsonb_build_object(
    'meta', jsonb_build_object(
      'as_of', p_as_of,
      'as_of_day', public.crm_local_date(p_as_of),
      'complete_until', (v_end at time zone 'Europe/Istanbul')::date - 1,
      'window', jsonb_build_object('from', v_from, 'to', v_to, 'requested_from', p_from, 'requested_to', p_to, 'start', v_start, 'end', v_end),
      'granularity', v_unit,
      'data_since', (select min(c.created_at) from public.search_criteria c where c.organization_id = p_org),
      'scope', case when f.mine then 'mine' else 'office' end,
      'k', 5,
      'filters', jsonb_build_object('listing_type', f.listing_type, 'category', f.category, 'city_id', f.city_id, 'district_id', f.district_id)
    ),
    -- Dönem toplamları ve seri: yalnız tekil müşteri (kriter sayısı yok), k-anonim
    'totals', jsonb_build_object(
      'new', (select public._crm_radar_count(count(distinct c.customer_id)) from created c),
      'fulfilled', (select public._crm_radar_count(count(distinct c.customer_id)) from closed c where c.status = 'fulfilled'),
      'cancelled', (select public._crm_radar_count(count(distinct c.customer_id)) from closed c where c.status = 'cancelled')
    ),
    'series', coalesce((
      select jsonb_agg(jsonb_build_object(
               'start', k.b,
               'end', (k.b + v_step)::date - 1,
               'new', (select public._crm_radar_count(count(distinct c.customer_id)) from created c where c.b = k.b),
               'fulfilled', (select public._crm_radar_count(count(distinct c.customer_id)) from closed c where c.b = k.b and c.status = 'fulfilled'),
               'cancelled', (select public._crm_radar_count(count(distinct c.customer_id)) from closed c where c.b = k.b and c.status = 'cancelled'))
             order by k.b)
        from buckets k), '[]'::jsonb)
  ) into r;
  -- İkincil bastırma: her ölçünün zaman serisi bir bölüntüdür (toplamı üst kartta)
  foreach m in array array['new', 'fulfilled', 'cancelled'] loop
    v := public._crm_radar_secondary((select jsonb_agg(t.x -> m order by t.i) from jsonb_array_elements(r -> 'series') with ordinality as t (x, i)));
    r := jsonb_set(r, '{series}', (select jsonb_agg(t.x || jsonb_build_object(m, v -> (t.i::int - 1)) order by t.i)
                                     from jsonb_array_elements(r -> 'series') with ordinality as t (x, i)));
  end loop;
  return r;
end;
$$;
revoke all on function public.crm_radar_trend(uuid, date, date, timestamptz, jsonb) from public, anon;
grant execute on function public.crm_radar_trend(uuid, date, date, timestamptz, jsonb) to authenticated;

notify pgrst, 'reload schema';
