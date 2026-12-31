-- =============================================================================
-- Konsolda "gerçek ofis" işareti: demo şeridini tek ofiste kapatan ve yeniden açan işlem (GO)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya kendiliğinden uygulanmaz; yayın sahibin yazılı onayıyla
-- supabase/ops/real_office_console/ runbook'u (01–05) ile yapılır.
--
-- İşaretin kendisi yeni değildir: org_feature_grants tablosunda 'org.demo' için açıkça kapalı (enabled = false), süresi dolmamış
--   satır (src/platform/tenant/real-office-mark.ts). Bu dosya yalnız onu yazan konsol işlemini ekler; hiçbir ofisi işaretlemez.
--   * platform_set_real_office(ofis, kısa ad, işaretle): yalnız süper yönetici ve iki adımlı doğrulanmış (aal2) oturum.
--     Kısa ad ofisin kısa adıyla birebir aynı değilse yazmaz ('confirmation_required').
--   * Kurgusal ofis (org.demo açık) hiçbir yönde değişmez ('fictional_office'): o satır gerçek kişiye e-posta gitmesini engeller.
--   * Geri alma yalnız kapalı satırı siler. İki yön de işlem kaydına yazılır (kişisel veri yok).
--
-- Ön koşul: feature_matrix, platform_admin_mfa. Mevcut veri değişmez.
-- Testler: tests/security/real-office-console.test.mjs (GO-01…).
--
-- GERİ DÖNÜŞ: (05_rollback.sql; konulmuş işaretler yerinde kalır)
--   drop function if exists public.platform_set_real_office(uuid, text, boolean);
-- =============================================================================

create or replace function public.platform_set_real_office(p_org uuid, p_slug text, p_real boolean)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_slug text;
  v_grant public.org_feature_grants%rowtype;
  v_marked boolean;
begin
  if not (coalesce((select public.is_super_admin()), false) and (select public.session_aal()) = 'aal2') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- Aynı ofiste iki işlem sıraya girer; işaret kilitten SONRA okunur
  select o.slug into v_slug from public.organizations o where o.id = p_org for no key update;
  if not found or p_real is null then
    raise exception 'invalid_organization' using errcode = 'P0001';
  end if;
  if p_slug is distinct from v_slug then
    raise exception 'confirmation_required' using errcode = 'P0001';
  end if;
  select * into v_grant from public.org_feature_grants g where g.organization_id = p_org and g.feature_key = 'org.demo';
  if v_grant.enabled then
    raise exception 'fictional_office' using errcode = 'P0001';
  end if;
  v_marked := v_grant.enabled is false and (v_grant.expires_at is null or v_grant.expires_at > now());
  if v_marked = p_real then
    return 'unchanged';
  end if;
  if p_real then
    insert into public.org_feature_grants (organization_id, feature_key, enabled, reason, granted_by, granted_at, expires_at)
    values (p_org, 'org.demo', false, 'Gerçek ofis: demo şeridi kapalı (konsol)', (select auth.uid()), now(), null)
    on conflict (organization_id, feature_key) do update
      set enabled = false, reason = excluded.reason, granted_by = excluded.granted_by, granted_at = excluded.granted_at, expires_at = null;
  else
    delete from public.org_feature_grants g where g.organization_id = p_org and g.feature_key = 'org.demo' and not g.enabled;
  end if;
  perform public.log_security_event(p_org, case when p_real then 'organization.real_office_marked' else 'organization.real_office_unmarked' end,
    (select auth.uid()), 'organization', p_org::text, null, '{}'::jsonb, null);
  return 'changed';
end;
$$;

revoke all on function public.platform_set_real_office(uuid, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.platform_set_real_office(uuid, text, boolean) to authenticated;

notify pgrst, 'reload schema';
