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
--     Tanımlayıcı (security definer) tetikleyici ve fonksiyonlar ile sunucu anahtarı (service_role) etkilenmez.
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
-- GERİ DÖNÜŞ (05_rollback.sql): YALNIZ devir tetikleyicisi kaldırılır; etkinlik güvenlik kuralı (a0) KALDIRILMAZ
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
  -- Yalnız istemci rolü (PostgREST 'authenticated'); tanımlayıcı fonksiyonlar (sahibi postgres) ve service_role güvenilir yoldur
  if current_user <> 'authenticated' then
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

notify pgrst, 'reload schema';
