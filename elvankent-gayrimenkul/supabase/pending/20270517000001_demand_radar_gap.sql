-- =============================================================================
-- P5-3 · Talep Radar — karşılanmamış talep (boşluk) ve en çok aranan ilanlar (DRG)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya uygulanmaz. Yayına sahibin yazılı onayı ve
-- supabase/ops/demand_radar_gap/ betikleriyle alınır. Ön koşul: DR (20270510000001_demand_radar.sql: _crm_radar_gate,
-- _crm_radar_filters, _crm_radar_active, _crm_radar_count, _crm_radar_secondary) ve MC (20270208000001_match_core.sql +
-- 20270222000001_match_events.sql: _crm_match_gate, _crm_match_pairs); 01 denetler.
--
-- Onay: sahip, "P5 kodlamasına başla" (16.12.2026); plan P5-3 (M-14a/b/c, M-15), OD-2 (boşluk ayrıca match.core), OD-16 (±%10
-- yakın eşleşme tamamen hariç). YENİ TABLO, GÖRÜNÜM, POLİTİKA, İNDEKS, PAKET ANAHTARI YOK; mevcut veri DEĞİŞMEZ. Tek okuma
-- fonksiyonu:
--
--   * crm_radar_gap(org, filters) → totals (etkin müşteri, hiçbir ilanla tam eşleşmeyen müşteri — M-14a), regions (bölgede
--                                     karşılanmamış müşteri — M-14b — ve nedeni — M-14c), listings (en çok tam eşleşen tekil
--                                     müşteriye sahip ilk 50 yayındaki ilan — M-15)
--
-- Tek eşleştirme kuralı: KARAYS Match (_crm_match_pairs). Bu dosya eşleştirme mantığını TEKRARLAMAZ ve DEĞİŞTİRMEZ; çifti bir kez
-- (materialized) hesaplar ve YALNIZ kind = 'exact' çiftleri kullanır. ±%10 bütçe toleransıyla gelen yakın (near) çiftler hiçbir
-- sayıya girmez (OD-16): yakın eşleşmesi olan ama tam eşleşmesi olmayan müşteri "karşılanmamış" sayılır.
--
-- Güvenlik:
--   * SECURITY INVOKER, search_path = ''. _crm_match_pairs, fonksiyon sahibi (postgres / supabase_admin) çağırdığında kapısını
--     atlar; bu fonksiyon invoker olduğu için çağıran HER ZAMAN authenticated rolüdür: kapı ve RLS uygulanır. TANIMLAYICI
--     (definer) YARDIMCI YOK. Satırlar çağıranın RLS'inden geçer (search_criteria_read + crm_scope; danışman own / own_pool / all):
--     danışman listede göremediği müşteriyi burada da sayamaz.
--   * Kapı: _crm_radar_gate (leads.read + analytics.read; analytics.demand; askı) VE _crm_match_gate (match.core). Ofise özel
--     analytics.demand hakkı verilmiş Başlangıç ofisi Radar'ı görür, boşluk bölümü feature_unavailable döner.
--   * Kişisel veri YOK: müşteri / kriter kimliği, ad, iletişim, kriter başlığı ve not çıktıda bulunmaz. İlan kimliği, başlığı ve
--     referans numarası ofisin kendi ilanıdır (ilan ekranında zaten görünür).
--   * k-anonimlik (k = 5, DR ile aynı): her sayı hücresi YALNIZ tekil müşteri sayısıdır ({customers, suppressed}; kriter sayısı
--     YOK); 1–4 bastırılır, 0 gösterilir. Gerçek bölüntüler: üst kartta {karşılanmamış, karşılanan} etkin müşteriyi, her bölge
--     satırında {bölgede karşılanmamış, bölgede karşılanan} bölge talebini tam böler (bir müşteri ya biridir ya öteki). Karşılanan
--     hücresi çıktıda YOKTUR ama talepten çıkarılarak bulunabileceği için bölüntüye ikincil bastırma (_crm_radar_secondary)
--     uygulanır: karşılanan 1–4 ise karşılanmamış da gizlenir. İlan listesi bölüntü değildir (bir müşteri birden çok ilana uyar).
--   * Bastırılmış hücreler sıralamada sayıya göre DİZİLMEZ (görünürler önce, sayıya göre; bastırılmışlar sonra, bölge adına /
--     yayın tarihine göre). İlan listesi seçimi de aynı sırayla yapılır (bastırılmış ilanların hangisinin ilk 50'ye girdiği
--     sayılarını açığa çıkarmaz). Neden (M-14c) yalnız karşılanmamış > 0 iken döner; bastırılmış hücrenin 0 olmadığı zaten bilinir.
--   * Kabul edilen artıklar DR ile aynı (pending 20270510000001 başlığı): farklı süzgeçlerin farkı ve iki bastırılmış hücrenin
--     toplamı yalnız SINIRLAR; yetki yükseltmesi değildir (çağıran bu müşterileri listede zaten görür).
--
-- Hesap kuralları:
--   * Küme: DR ile AYNI (_crm_radar_active + _crm_radar_filters: ilan türü zorunlu, kategori, il / ilçe, kapsam); dolayısıyla DR'nin
--     ARŞİV KURALI da geçerlidir: arşivli müşterinin kriteri etkin / karşılanmamış / ilan müşteri sayısına girmez, k = 5 arşivli hariç
--     sayıyla hesaplanır (çiftler `base` ile birleştirildiği için Match'in arşivli müşteri çiftleri düşer). Para birimi
--     süzgeci kabul edilir ama boşlukta kullanılmaz (bütçe denetimi Match kuralının içindedir).
--   * Çiftler: kriter seçili kümede (ilan türü, kategori, kapsam) VE ilan seçili kategoride (kategorisi belirtilmemiş kriter yalnız
--     seçili kategorideki ilanlarla karşılanmış sayılır). Bölge süzgeci çiftleri DEĞİL kriter kümesini (s, DR ile aynı) daraltır.
--   * M-14a: s'deki etkin müşterilerden, s'deki HİÇBİR kriteri hiçbir yayındaki ilanla tam eşleşmeyenler.
--   * M-14b: DR bölge kuralı (il görünümünde city_id; ilçe görünümünde yalnız district_id = B; mahalle görünümünde yalnız
--     neighborhood_id = B). Bölge talebi = o düzeyde B'de konum satırı olan müşteri (M-03 ile aynı); bölgede karşılanan = B'de konum
--     satırı olan bir kriteri, B'deki (aynı düzeyde) bir ilanla tam eşleşen müşteri; karşılanmamış = talep − karşılanan. Yalnız
--     talebi olan bölgeler listelenir; üst bölge geneli ve konumsuz kovalar boşluk tablosunda yoktur.
--   * M-14c: karşılanmamış > 0 iken arz (M-12, DR ile aynı) 0 ise no_supply ("Portföyde ilan yok"), değilse no_match ("İlan var,
--     kriterlere uyan yok").
--   * M-15: seçili il / ilçedeki (aynı ilan türü ve kategori) yayındaki ilanlar; tam eşleşen tekil müşteri ≥ 1; ilk 50.
--   * Ölçek (hedef ≈ 2 sn; PostgREST authenticated statement_timeout 8 sn). Match kuralının maliyeti aday çift (görünür etkin
--     kriter × aynı türdeki yayındaki ilan) başına ofis genelini gören çağıranda ≈ 1,1 µs, own / own_pool danışmanda (RLS her
--     satırda) ≈ 2,3 µs'dir ve kural değiştirilmez. İki yol, yalnız biri çalışır; sonuç AYNIDIR:
--       tam yol      aday çift ≤ 1,5 M (crm_all_org_ids dışındaki çağıranda ≤ 0,8 M) ise _crm_match_pairs(org, null, null) BİR kez;
--       ön süzgeç    (plan §6.3) değilse yalnız seçili coğrafyadaki ilanlara uyabilecek kriterler (seçili il / ilçe ile kesişen
--                    konum, konum fark etmez, konum belirtilmemiş; kapsam dahil) için kriter başına _crm_match_pairs(org, kriter,
--                    null). Kriter başına ≈ 8 ms + 1,3 µs × yayındaki ilan (Match kapısı her çağrıda); kriter × (ilan + 6.000)
--                    (own / own_pool çağıranda × 1,2) ≤ 1 M değilse too_broad ("bir ilçe seçin ya da Kendi müşterilerim").
--                    Yerel ölçüm P5-3 raporunda.
--
-- Tekrar çalıştırılabilir.
--
-- GERİ DÖNÜŞ: (demand_radar_gap/05_rollback.sql)
--   drop function if exists public.crm_radar_gap(uuid, jsonb);
-- =============================================================================

-- -----------------------------------------------------------------------------
-- (1) Boşluk görünümü
-- -----------------------------------------------------------------------------
-- base: etkin küme (DR) · loc: konumları · s: seçili coğrafya · pr: seçili ilan türü / kategorideki yayındaki ilanlar ·
-- ex: tam çiftler (Match, yalnız exact) · met / reg: üst kart ve bölge bölüntüleri · top: M-15
create or replace function public.crm_radar_gap(p_org uuid, p_filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  f record;
  -- Ölçek sınırları: başlıktaki "Ölçek" (own / own_pool çağıranda daha düşük)
  v_full_cap bigint := 1500000;
  v_pre_cap constant bigint := 1000000;
  v_pre_weight numeric := 1.0;
  v_top constant integer := 50;
  v_full bigint;
  v_pub bigint;
  v_pre bigint;
  v_lateral boolean := false;
  r jsonb;
begin
  perform public._crm_radar_gate(p_org);
  perform public._crm_match_gate(p_org);
  select * into f from public._crm_radar_filters(p_filters);
  if not (p_org in (select public.crm_all_org_ids())) then
    v_full_cap := 800000;
    v_pre_weight := 1.2;
  end if;

  -- Tam yol maliyeti: aday çift = görünür etkin kriter × aynı türdeki yayındaki ilan
  select coalesce(sum(c.n * p.n), 0), coalesce(sum(p.n), 0) into v_full, v_pub
    from (select p.listing_type, count(*) as n from public.properties p
           where p.organization_id = p_org and p.status = 'published' and p.deleted_at is null group by 1) p
    left join (select c.listing_type, count(*) as n from public.search_criteria c
                where c.organization_id = p_org and c.status = 'active' group by 1) c on c.listing_type = p.listing_type;
  if v_full > v_full_cap then
    -- Ön süzgeç (plan §6.3): seçili coğrafyadaki ilanlara uyabilecek kriterler (cand ile aynı koşul)
    select count(*) into v_pre
      from public._crm_radar_active(p_org, f.listing_type, f.category, f.mine) b
     where f.city_id is null or b.location_any
        or not exists (select 1 from public.search_criteria_locations l where l.criteria_id = b.criteria_id)
        or exists (select 1 from public.search_criteria_locations l where l.criteria_id = b.criteria_id and l.city_id = f.city_id
                     and (f.district_id is null or l.district_id is null or l.district_id = f.district_id));
    if v_pre * (v_pub + 6000) * v_pre_weight > v_pre_cap then
      raise exception 'too_broad' using errcode = 'P0001', hint = 'Seçim çok geniş: bir ilçe seçin ya da "Kendi müşterilerim" kapsamına geçin.';
    end if;
    v_lateral := true;
  end if;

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
    select b.criteria_id, b.customer_id from base b
     where f.city_id is null
        or exists (select 1 from loc where loc.criteria_id = b.criteria_id and loc.city_id = f.city_id
                     and (f.district_id is null or loc.district_id = f.district_id))
  ),
  pr as materialized (
    select p.id, p.title, p.reference_no, p.city_id, p.district_id, p.neighborhood_id, p.published_at,
           case f.level when 'city' then p.city_id when 'district' then p.district_id else p.neighborhood_id end as rid,
           (f.city_id is null or p.city_id = f.city_id) and (f.district_id is null or p.district_id = f.district_id) as in_geo
      from public.properties p
     where p.organization_id = p_org and p.status = 'published' and p.deleted_at is null
       and p.listing_type = f.listing_type and (f.category is null or p.category = f.category)
  ),
  cand as (
    select b.criteria_id from base b
     where f.city_id is null or b.location_any
        or not exists (select 1 from loc where loc.criteria_id = b.criteria_id)
        or exists (select 1 from loc where loc.criteria_id = b.criteria_id and loc.city_id = f.city_id
                     and (f.district_id is null or loc.district_id is null or loc.district_id = f.district_id))
  ),
  -- KARAYS Match tek kuralı; YALNIZ exact. İki yoldan yalnız biri çalışır (sonuç aynı)
  mp as (
    select m.criteria_id, m.customer_id, m.property_id, m.kind
      from public._crm_match_pairs(p_org, null, null) m
     where not v_lateral
    union all
    select m.criteria_id, m.customer_id, m.property_id, m.kind
      from cand cross join lateral public._crm_match_pairs(p_org, cand.criteria_id, null) m
     where v_lateral
  ),
  ex as materialized (
    select distinct mp.criteria_id, mp.customer_id, mp.property_id, pr.rid, pr.in_geo
      from mp
      join base b on b.criteria_id = mp.criteria_id
      join pr on pr.id = mp.property_id
     where mp.kind = 'exact'
  ),
  met_c as (select distinct ex.criteria_id from ex),
  tot as (
    select count(distinct s.customer_id) as active, count(distinct s.customer_id) filter (where mc.criteria_id is not null) as met
      from s left join met_c mc on mc.criteria_id = s.criteria_id
  ),
  -- Bölge talebi (M-03) ve bölgede karşılanan (aynı bölgedeki ilanla tam çift)
  lv as (
    select distinct loc.criteria_id, loc.customer_id,
           case f.level when 'city' then loc.city_id when 'district' then loc.district_id else loc.neighborhood_id end as rid
      from loc
     where case f.level when 'city' then true
                        when 'district' then loc.city_id = f.city_id and loc.district_id is not null
                        else loc.district_id = f.district_id and loc.neighborhood_id is not null end
  ),
  dem as (select lv.rid, count(distinct lv.customer_id) as cu from lv group by lv.rid),
  dmet as (
    select lv.rid, count(distinct lv.customer_id) as met
      from lv join ex on ex.criteria_id = lv.criteria_id and ex.rid = lv.rid
     group by lv.rid
  ),
  sup as (select pr.rid, count(*) as n from pr where pr.in_geo group by pr.rid),
  reg as (
    select d.rid, d.cu, d.cu - coalesce(m.met, 0) as unmet, coalesce(sp.n, 0) as supply,
           public._crm_radar_secondary(jsonb_build_array(public._crm_radar_count(d.cu - coalesce(m.met, 0)), public._crm_radar_count(coalesce(m.met, 0)))) -> 0 as unmet_cell,
           case f.level when 'city' then (select c.name from public.cities c where c.id = d.rid)
                        when 'district' then (select x.name from public.districts x where x.id = d.rid)
                        else (select n.name from public.neighborhoods n where n.id = d.rid) end as name
      from dem d
      left join dmet m on m.rid = d.rid
      left join sup sp on sp.rid = d.rid
     where d.rid is not null and d.cu > 0
  ),
  -- M-15: seçili coğrafyadaki ilanlar
  lst as (
    select ex.property_id, count(distinct ex.customer_id) as cu from ex where ex.in_geo group by ex.property_id
  ),
  top as (
    select pr.*, l.cu, l.cu between 1 and 4 as hidden
      from lst l join pr on pr.id = l.property_id
     order by l.cu between 1 and 4, case when l.cu between 1 and 4 then null else l.cu end desc nulls last, pr.published_at desc nulls last, pr.id
     limit v_top
  )
  select jsonb_build_object(
    'meta', jsonb_build_object(
      'as_of', now(),
      'today', public.crm_local_date(now()),
      'scope', case when f.mine then 'mine' else 'office' end,
      'k', 5,
      'level', f.level,
      'match', 'exact',
      'path', case when v_lateral then 'prefilter' else 'full' end,
      'listing_limit', v_top,
      'filters', jsonb_build_object('listing_type', f.listing_type, 'category', f.category, 'city_id', f.city_id, 'district_id', f.district_id)
    ),
    'totals', (select jsonb_build_object(
                 'active', public._crm_radar_count(t.active),
                 'unmet', public._crm_radar_secondary(jsonb_build_array(public._crm_radar_count(t.active - t.met), public._crm_radar_count(t.met))) -> 0)
                 from tot t),
    'regions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', g.rid,
               'name', g.name,
               'demand', public._crm_radar_count(g.cu),
               'unmet', g.unmet_cell,
               'supply', g.supply,
               'no_supply', g.supply = 0,
               'reason', case when g.unmet = 0 then null when g.supply = 0 then 'no_supply' else 'no_match' end)
             order by (g.unmet_cell ->> 'suppressed')::boolean,
                      case when (g.unmet_cell ->> 'suppressed')::boolean then null else g.unmet end desc nulls last, g.name, g.rid)
        from reg g), '[]'::jsonb),
    'listings', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id,
               'title', t.title,
               'reference_no', t.reference_no,
               'city', (select c.name from public.cities c where c.id = t.city_id),
               'district', (select x.name from public.districts x where x.id = t.district_id),
               'neighborhood', (select n.name from public.neighborhoods n where n.id = t.neighborhood_id),
               'published_at', t.published_at,
               'customers', public._crm_radar_count(t.cu))
             order by t.hidden, case when t.hidden then null else t.cu end desc nulls last, t.published_at desc nulls last, t.id)
        from top t), '[]'::jsonb)
  ) into r;
  return r;
end;
$$;
revoke all on function public.crm_radar_gap(uuid, jsonb) from public, anon;
grant execute on function public.crm_radar_gap(uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
