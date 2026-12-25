-- =============================================================================
-- "Yalnız site ve ilan" kipi: işaretli ofiste müşteri verisi hiçbir yoldan yazılamaz (SO)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya kendiliğinden uygulanmaz; yayın sahibin yazılı onayıyla
-- supabase/ops/site_only/ runbook'u (01–05) ile yapılır.
--
-- İşaret: org_feature_grants tablosunda 'org.site_only' (işaret türü, açık, süresi dolmamış). Varsayılan KAPALI: kayıt yoksa hiçbir
--   ofisin davranışı değişmez.
--   * public_site_only(ofis): işaret açık mı. Ziyaretçi sitesi de okur (form mu, telefon düğmesi mi); başka bilgi vermez.
--   * aa0_site_only_guard: işaretli ofiste müşteri, talep, randevu, seçki, arama kriteri, görev ve müşteri etiketi EKLENEMEZ.
--     Tetikleyici olduğu için panel, doğrudan API, veritabanı fonksiyonları (submit_lead, submit_search_request, present_*, crm_*)
--     ve sunucu anahtarı aynı kurala takılır. Bağlı tablolar (iletişim bilgisi, talep geçmişi, seçki kalemi) üst kayıt olmadan
--     yazılamaz. Var olan satırın güncellenmesi ve silinmesi engellenmez (kişisel veri silme yolu kapanmasın).
--   * property_locations: işaretli ofiste ilanın gizli açık adres notu yazılamaz; harita noktası yazılır.
--   * property_events: işaretli ofiste görüntülenme / tıklama olayı ve ziyaretçinin IP özeti yazılamaz (track_event ve doğrudan yazma);
--     sayaç toplamı da artmaz. Eski özetin silinmesi serbesttir.
--   * platform_set_site_only(ofis, aç): yalnız süper yönetici. Ofiste bu türden kayıt varsa açmaz ('site_only_has_records', sayılar
--     ayrıntıda); hiçbir kayıt silmez. Açma ve kapama işlem kaydına yazılır.
-- Eşzamanlılık: tetikleyici ofis satırını paylaşımlı kilitler, açma işlemi aynı satırı tek başına kilitler. Açma sürerken eklenen kayıt
--   ya önce biter ve sayılır ya da açma bittikten sonra reddedilir.
--
-- Ön koşul: feature_matrix, customer_management, search_criteria, tasks_today. Mevcut veri değişmez.
-- Testler: tests/security/site-only.test.mjs (SO-01…).
--
-- GERİ DÖNÜŞ: (05_rollback.sql; işaretli ofis varken DURUR)
--   drop trigger if exists aa0_site_only_guard on public.customers;
--   drop trigger if exists aa0_site_only_guard on public.leads;
--   drop trigger if exists aa0_site_only_guard on public.appointments;
--   drop trigger if exists aa0_site_only_guard on public.collections;
--   drop trigger if exists aa0_site_only_guard on public.search_criteria;
--   drop trigger if exists aa0_site_only_guard on public.tasks;
--   drop trigger if exists aa0_site_only_guard on public.customer_tags;
--   drop trigger if exists aa0_site_only_guard on public.property_locations;
--   drop trigger if exists aa0_site_only_guard on public.property_events;
--   drop function if exists public.platform_set_site_only(uuid, boolean);
--   drop function if exists public.site_only_guard();
--   drop function if exists public.public_site_only(uuid);
--   delete from public.feature_catalog where key = 'org.site_only';
-- =============================================================================

insert into public.feature_catalog (key, label, kind) values
  ('org.site_only', 'Yalnız site ve ilan', 'marker')
on conflict (key) do nothing;

create or replace function public.public_site_only(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.org_feature_grants g
     where g.organization_id = p_org and g.feature_key = 'org.site_only' and g.enabled
       and (g.expires_at is null or g.expires_at > now()));
$$;

revoke all on function public.public_site_only(uuid) from public;
grant execute on function public.public_site_only(uuid) to anon, authenticated, service_role;

create or replace function public.site_only_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := new.organization_id;
begin
  if tg_table_name in ('property_locations', 'property_events') then
    if tg_table_name = 'property_locations' then
      if nullif(btrim(new.address), '') is null then
        return new;
      end if;
    elsif tg_op = 'UPDATE' then
      -- Ziyaretçi özetini silmek serbesttir; yeni özet yazmak ve olayı başka ilana taşımak denetlenir
      if new.session_hash is null and new.property_id = old.property_id then
        return new;
      end if;
    end if;
    -- Ofis ilandan okunur: istemcinin gönderdiği organization_id sonraki tetikleyicide düzeltilir, burada güvenilmez
    select p.organization_id into v_org from public.properties p where p.id = new.property_id;
  end if;
  -- Açma işlemiyle sıraya girer; işaret kilitten SONRA okunur
  perform 1 from public.organizations o where o.id = v_org for key share;
  if public.public_site_only(v_org) then
    raise exception 'site_only_mode' using errcode = 'P0001',
      hint = case tg_table_name
        when 'property_locations' then 'Bu ofis yalnız site ve ilan kipinde: açık adres notu kaydedilmez.'
        when 'property_events' then 'Bu ofis yalnız site ve ilan kipinde: ilan görüntülenmesi sayılmaz.'
        else 'Bu ofis yalnız site ve ilan kipinde: müşteri, talep, randevu, sunum ve görev kaydı kapalıdır.' end;
  end if;
  return new;
end;
$$;

revoke all on function public.site_only_guard() from public, anon, authenticated;

drop trigger if exists aa0_site_only_guard on public.customers;
create trigger aa0_site_only_guard before insert or update of organization_id on public.customers
  for each row execute function public.site_only_guard();
drop trigger if exists aa0_site_only_guard on public.leads;
create trigger aa0_site_only_guard before insert or update of organization_id on public.leads
  for each row execute function public.site_only_guard();
drop trigger if exists aa0_site_only_guard on public.appointments;
create trigger aa0_site_only_guard before insert or update of organization_id on public.appointments
  for each row execute function public.site_only_guard();
drop trigger if exists aa0_site_only_guard on public.collections;
create trigger aa0_site_only_guard before insert or update of organization_id on public.collections
  for each row execute function public.site_only_guard();
drop trigger if exists aa0_site_only_guard on public.search_criteria;
create trigger aa0_site_only_guard before insert or update of organization_id on public.search_criteria
  for each row execute function public.site_only_guard();
drop trigger if exists aa0_site_only_guard on public.tasks;
create trigger aa0_site_only_guard before insert or update of organization_id on public.tasks
  for each row execute function public.site_only_guard();
drop trigger if exists aa0_site_only_guard on public.customer_tags;
create trigger aa0_site_only_guard before insert or update of organization_id on public.customer_tags
  for each row execute function public.site_only_guard();
drop trigger if exists aa0_site_only_guard on public.property_locations;
create trigger aa0_site_only_guard before insert or update of address, property_id on public.property_locations
  for each row execute function public.site_only_guard();
drop trigger if exists aa0_site_only_guard on public.property_events;
create trigger aa0_site_only_guard before insert or update of session_hash, property_id on public.property_events
  for each row execute function public.site_only_guard();

create or replace function public.platform_set_site_only(p_org uuid, p_enabled boolean)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_counts jsonb;
begin
  perform public.assert_super_admin();
  perform 1 from public.organizations o where o.id = p_org for update;
  if not found or p_enabled is null then
    raise exception 'invalid_organization' using errcode = 'P0001';
  end if;
  if public.public_site_only(p_org) = p_enabled then
    return 'unchanged';
  end if;
  if p_enabled then
    -- Çöp kutusundakiler ve kapanmış kayıtlar da sayılır
    v_counts := jsonb_build_object(
      'customers', (select count(*) from public.customers x where x.organization_id = p_org),
      'leads', (select count(*) from public.leads x where x.organization_id = p_org),
      'appointments', (select count(*) from public.appointments x where x.organization_id = p_org),
      'collections', (select count(*) from public.collections x where x.organization_id = p_org),
      'criteria', (select count(*) from public.search_criteria x where x.organization_id = p_org),
      'tasks', (select count(*) from public.tasks x where x.organization_id = p_org),
      'tags', (select count(*) from public.customer_tags x where x.organization_id = p_org),
      'addresses', (select count(*) from public.property_locations x where x.organization_id = p_org and nullif(btrim(x.address), '') is not null));
    if exists (select 1 from jsonb_each_text(v_counts) c where c.value <> '0') then
      raise exception 'site_only_has_records' using errcode = 'P0001', detail = v_counts::text;
    end if;
    insert into public.org_feature_grants (organization_id, feature_key, enabled, reason, granted_by, granted_at, expires_at)
    values (p_org, 'org.site_only', true, 'Yalnız site ve ilan kipi (konsol)', (select auth.uid()), now(), null)
    on conflict (organization_id, feature_key) do update
      set enabled = excluded.enabled, reason = excluded.reason, granted_by = excluded.granted_by, granted_at = excluded.granted_at, expires_at = null;
  else
    delete from public.org_feature_grants g where g.organization_id = p_org and g.feature_key = 'org.site_only';
  end if;
  perform public.log_security_event(p_org, case when p_enabled then 'organization.site_only_enabled' else 'organization.site_only_disabled' end,
    (select auth.uid()), 'organization', p_org::text, null, '{}'::jsonb, null);
  return 'changed';
end;
$$;

revoke all on function public.platform_set_site_only(uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function public.platform_set_site_only(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
