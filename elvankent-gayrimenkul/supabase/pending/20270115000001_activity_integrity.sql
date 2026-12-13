-- =============================================================================
-- P2-E (A) · Etkinlik kaydı bütünlüğü ve talep devri kaydı (AI)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya uygulanmaz. Yayına sahibin yazılı onayı ve
-- supabase/ops/activity_integrity/ betikleriyle alınır. Ön koşul: CD (20270105000001_calendar_digest.sql) ve öncekiler.
--
-- Onay: sahip, "Talep sorumlusu değiştiğinde mevcut etkinlik geçmişine otomatik devir kaydı eklenmesini P2-E kapsamında
-- onaylıyorum" ve "Talep devri kaydı ve etkinlik güvenliği düzeltmelerini onaylıyorum" (13.12). YENİ TABLO YOK.
--
-- Kapatılan açık (yerel testle gösterildi: tests/security/activity-integrity.test.mjs AI-01…03, düzeltmeden önce başarısız):
--   panel kullanıcısı lead_activities'e (a) başkası adına (created_by), (b) geriye / ileri tarihli (created_at),
--   (c) sistem türünde (status_change / system) kayıt ekleyebiliyordu. Bu, ilk yanıt süresini ve danışman atfını
--   değiştirmeye ve sahte devir kaydına izin verir. UPDATE / DELETE zaten kapalıydı (v2_security: revoke) — test korur.
--
--   * a0_activity_integrity (BEFORE INSERT, invoker): istemci rolünden (authenticated) gelen eklemede
--     created_by := auth.uid(), created_at := now(), metadata := '{}'; tür yalnız note / call / whatsapp / email / meeting.
--     Güvenilir yol İZİN LİSTESİ ile: sunucu anahtarı (service_role) ve tanımlayıcı fonksiyonların sahibi (postgres).
--     Adı 'a0_' ile başlar: aynı olaydaki diğer BEFORE tetikleyicilerinden (aa2_…) ÖNCE çalışır.
--   * zz_lead_assignment_log (AFTER INSERT / UPDATE OF assigned_to, definer): sorumlu GERÇEKTEN değiştiğinde aynı işlem
--     içinde bir 'system' etkinliği yazar: metadata = {event:'assignment', action:'initial'|'transfer'|'unassign',
--     from, to, actor:'user'|'system'}; created_by = işlemi yapan kullanıcı (kullanıcısız işlemde BOŞ, 'system').
--     Tablo düzeyinde olduğu için sorumluyu değiştiren bütün yollar (panel, web formu, müşteri devri, havuzdan alma,
--     danışman çıkarma) aynı kurala tabidir. Geriye dönük kayıt ÜRETİLMEZ.
--   * platform_settings.activity_integrity_since: kuralların yürürlüğe girdiği an (yalnız ilk uygulamada yazılır).
--     Analitik bu tarihten önceki temas kayıtlarını "doğrulanmamış" olarak işaretler.
--
-- Tekrar çalıştırılabilir. Mevcut veriye dokunmaz.
--
-- GERİ DÖNÜŞ: (05_rollback.sql) YALNIZ devir tetikleyicisi kaldırılır; etkinlik güvenlik kuralı (a0) KALDIRILMAZ
-- (geri alma güvenliği gevşetemez) ve biriken devir kayıtları SİLİNMEZ.
--   drop trigger if exists zz_lead_assignment_log on public.leads;
--   drop function if exists public.crm_lead_assignment_log();
-- =============================================================================

-- -----------------------------------------------------------------------------
-- (1) Yürürlük anı
-- -----------------------------------------------------------------------------
alter table public.platform_settings add column if not exists activity_integrity_since timestamptz;
update public.platform_settings set activity_integrity_since = now() where id and activity_integrity_since is null;

-- -----------------------------------------------------------------------------
-- (2) İstemci eklemelerinde sahip, zaman, tür ve üst veri zorlanır
-- -----------------------------------------------------------------------------
create or replace function public.crm_activity_integrity()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- İZİN LİSTESİ: yalnız sunucu anahtarı (service_role) ve tanımlayıcı (security definer) fonksiyonların sahibi güvenilir yoldur.
  -- Başka her rol (authenticated, anon ya da ileride eklenecek bir rol) zorlamaya tabidir. Kural: tanımlayıcı bir fonksiyon bu
  -- tabloya KULLANICI GİRDİSİ olarak kind / metadata / created_by / created_at yazmaz.
  if current_user in ('service_role', 'postgres', 'supabase_admin') then
    return new;
  end if;
  if new.kind::text not in ('note', 'call', 'whatsapp', 'email', 'meeting') then
    raise exception 'activity_kind_forbidden' using errcode = '42501',
      hint = 'Sistem kayıtları yalnız sunucu tarafından oluşturulur.';
  end if;
  new.created_by := (select auth.uid());
  new.created_at := now();
  new.metadata := '{}'::jsonb;
  return new;
end;
$$;

revoke all on function public.crm_activity_integrity() from public, anon, authenticated;

drop trigger if exists a0_activity_integrity on public.lead_activities;
create trigger a0_activity_integrity before insert on public.lead_activities
  for each row execute function public.crm_activity_integrity();

-- -----------------------------------------------------------------------------
-- (3) Talep devri kaydı — sorumlu değişikliğiyle aynı işlemde
-- -----------------------------------------------------------------------------
create or replace function public.crm_lead_assignment_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old uuid := case when tg_op = 'UPDATE' then old.assigned_to end;
  v_uid uuid := (select auth.uid());
begin
  if new.assigned_to is not distinct from v_old then
    return null;
  end if;
  insert into public.lead_activities (organization_id, lead_id, kind, body, metadata, created_by)
  values (new.organization_id, new.id, 'system', null,
          jsonb_build_object(
            'event', 'assignment',
            'action', case when v_old is null then 'initial' when new.assigned_to is null then 'unassign' else 'transfer' end,
            'from', v_old,
            'to', new.assigned_to,
            'actor', case when v_uid is null then 'system' else 'user' end),
          v_uid);
  return null;
end;
$$;

revoke all on function public.crm_lead_assignment_log() from public, anon, authenticated;

drop trigger if exists zz_lead_assignment_log on public.leads;
create trigger zz_lead_assignment_log after insert or update of assigned_to on public.leads
  for each row execute function public.crm_lead_assignment_log();

-- -----------------------------------------------------------------------------
-- (4) Müşteri zaman çizelgesi: devir kayıtları ayrı tür ('assignment') olarak, kronolojik.
--     P2-B gövdesi AYNEN korunur; yalnız devir satırları 'activity' yerine 'assignment' döner.
--     İzin / RLS değişmez (invoker; crm.timeline paket denetimi aynı).
-- -----------------------------------------------------------------------------
create or replace function public.crm_customer_timeline(p_customer uuid, p_limit integer default 100)
returns table(at timestamptz, kind text, lead_id uuid, ref_id text, title text, detail jsonb)
language plpgsql
stable
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_org uuid;
begin
  -- Müşteri çağıran için görünmüyorsa (RLS) boş döner
  select c.organization_id into v_org from public.customers c where c.id = p_customer;
  if v_org is null then
    return;
  end if;
  perform public.crm_feature_check(v_org, 'crm.timeline');
  return query
  select * from (
    select l.created_at, 'lead_created', l.id, l.id::text, coalesce(l.intent::text, 'other'), jsonb_build_object('source', l.source)
      from public.leads l where l.customer_id = p_customer and l.deleted_at is null
    union all
    select e.created_at, 'stage_changed', e.lead_id, e.id::text, coalesce(ts.name, 'Kapatıldı'),
           jsonb_build_object('from', fs.name, 'to', coalesce(ts.name, 'Kapatıldı'), 'outcome', e.outcome, 'lost_reason', e.lost_reason, 'by', e.changed_by)
      from public.lead_stage_events e
      join public.leads l on l.id = e.lead_id and l.customer_id = p_customer and l.deleted_at is null
      left join public.pipeline_stages fs on fs.id = e.from_stage_id
      left join public.pipeline_stages ts on ts.id = e.to_stage_id
    union all
    select a.created_at, 'activity', a.lead_id, a.id::text, a.kind::text, jsonb_build_object('body', left(a.body, 500), 'by', a.created_by)
      from public.lead_activities a
      join public.leads l on l.id = a.lead_id and l.customer_id = p_customer and l.deleted_at is null
     where a.kind <> 'status_change' and not (a.kind = 'system' and a.metadata ->> 'event' = 'assignment')
    union all
    select a.created_at, 'assignment', a.lead_id, a.id::text, a.metadata ->> 'action',
           jsonb_build_object('from', a.metadata ->> 'from', 'to', a.metadata ->> 'to', 'by', a.created_by, 'actor', a.metadata ->> 'actor')
      from public.lead_activities a
      join public.leads l on l.id = a.lead_id and l.customer_id = p_customer and l.deleted_at is null
     where a.kind = 'system' and a.metadata ->> 'event' = 'assignment'
    union all
    select ap.scheduled_at, 'appointment', ap.lead_id, ap.id::text, ap.status::text, jsonb_build_object('duration', ap.duration_minutes)
      from public.appointments ap where ap.customer_id = p_customer
    union all
    select c.created_at, 'collection', null::uuid, c.id::text, c.title, jsonb_build_object('revoked', c.revoked_at is not null, 'views', c.view_count)
      from public.collections c where c.customer_id = p_customer
  ) t (at, kind, lead_id, ref_id, title, detail)
  order by t.at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 300);
end;
$$;

notify pgrst, 'reload schema';
