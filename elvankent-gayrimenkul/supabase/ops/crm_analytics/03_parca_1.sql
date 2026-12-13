-- P2-E AN 03 · PARÇA 1/3 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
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
  if not exists (select 1 from pg_trigger where tgrelid = to_regclass('public.lead_activities') and tgname = 'a0_activity_integrity') then
    raise exception 'DUR: ön koşul eksik — önce activity_integrity (AI) runbook''u';
  end if;
  if not (to_regprocedure('public.has_org_permission(uuid,text)') is not null and to_regprocedure('public.org_feature_set(uuid)') is not null
            and to_regprocedure('public.crm_local_date(timestamp with time zone)') is not null and to_regclass('public.lead_stage_events') is not null
            and to_regclass('public.pipeline_stages') is not null and to_regclass('public.tasks') is not null
            and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings' and column_name = 'activity_integrity_since')) then raise exception 'DUR: çalışma anı bağımlılığı eksik'; end if;
end
$koruma$;

-- -----------------------------------------------------------------------------
-- (1) Yardımcılar
-- -----------------------------------------------------------------------------
-- Oran: payda < 5 ise oran NULL (yetersiz veri); pay ve payda her zaman döner
create or replace function public._crm_an_ratio(p_num bigint, p_den bigint)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object('num', coalesce(p_num, 0), 'den', coalesce(p_den, 0),
    'rate', case when coalesce(p_den, 0) >= 5 then round(coalesce(p_num, 0)::numeric / p_den, 4) end);
$$;

-- Süre istatistiği (saat / gün): n < 5 ise medyan ve %90 NULL
create or replace function public._crm_an_stat(p_vals double precision[])
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'n', coalesce(cardinality(p_vals), 0),
    'median', case when coalesce(cardinality(p_vals), 0) >= 5
                then (select round(percentile_cont(0.5) within group (order by v)::numeric, 2) from unnest(p_vals) v) end,
    'p90', case when coalesce(cardinality(p_vals), 0) >= 5
             then (select round(percentile_cont(0.9) within group (order by v)::numeric, 2) from unnest(p_vals) v) end);
$$;

-- Etkinlik güvenliği yürürlük anı: platform_settings istemciye kapalı; yalnız bu tek değer okunur
create or replace function public._crm_an_integrity_since()
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select ps.activity_integrity_since from public.platform_settings ps where ps.id;
$$;

-- Ortak denetim + pencere. Hata kodları: forbidden (izin), feature_unavailable (paket), invalid_range (aralık)
create or replace function public._crm_an_window(p_org uuid, p_from date, p_to date, p_as_of timestamptz, p_feature text,
  out w_start timestamptz, out w_end timestamptz)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_org is null or not public.has_org_permission(p_org, 'analytics.read') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.org_feature_set(p_org) f where f.feature_key = p_feature) then
    raise exception 'feature_unavailable' using errcode = 'P0001', hint = 'Bu analiz paketinizde bulunmuyor.';
  end if;
  -- Gelecek referans zamanı kabul edilmez (geçmiş "o günkü görünüm" serbesttir; yalnız çağıranın görebildiği veri)
  if p_from is null or p_to is null or p_as_of is null or p_from > p_to or p_to - p_from > 365 or p_as_of > now() + interval '5 minutes' then
    raise exception 'invalid_range' using errcode = '22023', hint = 'Tarih aralığı en çok 366 gün olabilir.';
  end if;
  w_start := p_from::timestamp at time zone 'Europe/Istanbul';
  w_end := least((p_to + 1)::timestamp at time zone 'Europe/Istanbul', p_as_of);
  if w_end <= w_start then
    raise exception 'invalid_range' using errcode = '22023', hint = 'Dönem henüz başlamadı.';
  end if;
end;
$$;

-- Dönemde kapanan talepler (Satış ve Ekip AYNI kümeyi kullanır): dönem sonundaki (p_end) durum kapalı ve son kapanış olayı
-- dönem içinde. Dönem sonundan sonraki yeniden açma geçmiş dönemi DEĞİŞTİRMEZ (tekrar üretilebilir). Olayı hiç olmayan
-- (P2-B öncesi) talepte güncel sonuç ve stage_changed_at. Invoker: satırlar çağıranın RLS'inden geçer.
create or replace function public._crm_an_closing(p_org uuid, p_start timestamptz, p_end timestamptz)
returns table (id uuid, created_at timestamptz, assigned_to uuid, outcome text, lost_reason text, closed_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
    select l.id, l.created_at, l.assigned_to, x.outcome, x.lost_reason, x.at as closed_at
      from (select distinct e.lead_id from public.lead_stage_events e
             where e.organization_id = p_org and e.outcome in ('won', 'lost') and e.created_at >= p_start and e.created_at < p_end) k
      join public.leads l on l.id = k.lead_id and l.deleted_at is null
      join lateral (select e.outcome, e.lost_reason, e.created_at as at from public.lead_stage_events e
                     where e.lead_id = l.id and e.created_at < p_end order by e.created_at desc, e.id desc limit 1) x on true
     where x.outcome in ('won', 'lost') and x.at >= p_start
    union all
    select l.id, l.created_at, l.assigned_to, l.outcome, l.lost_reason, l.stage_changed_at
      from public.leads l
     where l.organization_id = p_org and l.deleted_at is null and l.outcome in ('won', 'lost')
       and l.stage_changed_at >= p_start and l.stage_changed_at < p_end
       and not exists (select 1 from public.lead_stage_events e where e.lead_id = l.id);
$$;

commit;
select 'PARÇA 1/3 TAMAM' as durum;
