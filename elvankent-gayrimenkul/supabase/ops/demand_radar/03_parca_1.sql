-- P5-1 DR 03 · PARÇA 1/4 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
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
  if to_regclass('public.search_criteria_events') is null then
    raise exception 'DUR: ön koşul eksik — önce search_criteria (P2-D) runbook''u';
  end if;
  if to_regprocedure('public._crm_an_window(uuid,date,date,timestamp with time zone,text)') is null then
    raise exception 'DUR: ön koşul eksik — önce crm_analytics (P2-E) runbook''u';
  end if;
  if not (to_regclass('public.search_criteria') is not null and to_regclass('public.search_criteria_locations') is not null
            and to_regclass('public.search_criteria_events') is not null
            and to_regprocedure('public._crm_an_window(uuid,date,date,timestamp with time zone,text)') is not null
            and to_regprocedure('public.crm_local_date(timestamp with time zone)') is not null and to_regprocedure('public.org_feature_set(uuid)') is not null
            and to_regprocedure('public.org_entitlement(uuid)') is not null and to_regprocedure('public.has_org_permission(uuid,text)') is not null
            and to_regclass('public.feature_catalog') is not null and to_regclass('public.plan_features') is not null and to_regclass('public.org_feature_grants') is not null
            and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'customers' and column_name = 'merged_into')) then
    raise exception 'DUR: çalışma anı bağımlılığı eksik';
  end if;
  if (exists (select 1 from public.feature_catalog where key = 'analytics.demand')
             and (to_regprocedure('public.crm_radar(uuid,jsonb)') is null
                  or not exists (select 1 from public.feature_catalog where key = 'analytics.demand' and label = 'Talep Radar: bölgesel talep analizi' and kind = 'plan'))) then
    raise exception 'DUR: analytics.demand başka amaçla kullanılıyor';
  end if;
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_crm_radar_gate', '_crm_radar_cell', '_crm_radar_filters', '_crm_radar_bands', '_crm_radar_items', '_crm_radar_stats', '_crm_radar_secondary', '_crm_radar_partition', '_crm_radar_active', 'crm_radar', 'crm_radar_trend')
                   and p.oid not in (coalesce(to_regprocedure('public._crm_radar_gate(uuid)')::oid, 0), coalesce(to_regprocedure('public._crm_radar_cell(bigint,bigint)')::oid, 0), coalesce(to_regprocedure('public._crm_radar_filters(jsonb)')::oid, 0), coalesce(to_regprocedure('public._crm_radar_bands(numeric[],numeric[],uuid[])')::oid, 0), coalesce(to_regprocedure('public._crm_radar_items(text,integer[],uuid[])')::oid, 0), coalesce(to_regprocedure('public._crm_radar_stats(numeric[],uuid[])')::oid, 0), coalesce(to_regprocedure('public._crm_radar_secondary(jsonb)')::oid, 0), coalesce(to_regprocedure('public._crm_radar_partition(jsonb)')::oid, 0), coalesce(to_regprocedure('public._crm_radar_active(uuid,public.listing_type,public.property_category,boolean)')::oid, 0), coalesce(to_regprocedure('public.crm_radar(uuid,jsonb)')::oid, 0), coalesce(to_regprocedure('public.crm_radar_trend(uuid,date,date,timestamp with time zone,jsonb)')::oid, 0))) then
    raise exception 'DUR: aynı adla farklı imzalı fonksiyon var';
  end if;
  if (to_regclass('public.search_criteria_events_org_action_idx') is not null and not coalesce(pg_get_indexdef(to_regclass('public.search_criteria_events_org_action_idx')) like '%ON public.search_criteria_events USING btree (organization_id, action, created_at)', false)) then
    raise exception 'DUR: aynı adla farklı tanımlı indeks var';
  end if;
end
$koruma$;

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

-- Kimlik kırılımı (tür, oda, özellik): (kimlik, müşteri) çiftleri → kimliğe göre sıralı hücre listesi
create or replace function public._crm_radar_items(p_key text, p_ids integer[], p_customers uuid[])
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(p_key, t.id) || public._crm_radar_cell(t.cu, t.cr) order by t.id), '[]'::jsonb)
    from (select v.id, count(distinct v.c) as cu, count(*) as cr from unnest(p_ids, p_customers) as v (id, c) group by v.id) t;
$$;
revoke all on function public._crm_radar_items(text, integer[], uuid[]) from public, anon;
grant execute on function public._crm_radar_items(text, integer[], uuid[]) to authenticated;

-- Bütçe istatistiği (M-06): medyan yalnız tekil müşteri ≥ 5, %90 yalnız ≥ 10; örneklem sayısı döndürülmez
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
                                 then c.x || jsonb_build_object('customers', null, 'criteria', null, 'suppressed', true) else c.x end
                            order by c.i), '[]'::jsonb)
    from c;
$$;
revoke all on function public._crm_radar_secondary(jsonb) from public, anon;
grant execute on function public._crm_radar_secondary(jsonb) to authenticated;

-- Bölüntü nesnesi: değeri hücre olan anahtarlar ve hücre dizileri (bands, other_currencies) tek bölüntü olarak ele alınır;
-- diğer anahtarlar (currency, stats) dokunulmadan kalır

commit;
select 'PARÇA 1/4 TAMAM' as durum;
