-- =============================================================================
-- Bildirim ayarı işlem kaydı düzeltmesi (supabase/pending/20270616000002_notification_audit_fix.sql, BN) — 3/5 UYGULAMA (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Yalnız bir fonksiyonun iki satırı değişir; tablo, veri, politika, yetki ve tetikleyici DEĞİŞMEZ.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 03_apply.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

create temp table bn_once on commit drop as
  select (select concat_ws(' · ', 'sahip ' || pg_get_userbyid(p.proowner), case when p.prosecdef then 'definer' else 'invoker' end, coalesce(array_to_string(p.proconfig, ','), 'ayar yok'), coalesce(p.proacl::text, 'varsayılan yetki')) from pg_proc p where p.oid = to_regprocedure('public.audit_notification_settings()')) as ozellik, (select concat_ws(' / ', (select count(*) from public.organizations), (select count(*) from public.properties), (select count(*) from public.customers), (select count(*) from public.leads), (select count(*) from public.tasks), (select count(*) from public.appointments), (select count(*) from public.organization_notification_settings))) as sayilar;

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
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.audit_notification_settings()')), 'yok') not in ('164a7c1307cb34403e7e1a693b8c123d', 'bdf2cad181af77026e54555d3fcc6848') then
    raise exception 'DUR: audit_notification_settings gövdesi incelenen sürüm değil';
  end if;
  if not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.audit_notification_settings()') and p.prosecdef and p.proconfig = array['search_path=""']) or (select count(*) from pg_trigger t where t.tgrelid = to_regclass('public.organization_notification_settings') and not t.tgisinternal and t.tgname = 'audit_notification_settings' and t.tgenabled = 'O' and t.tgfoid = to_regprocedure('public.audit_notification_settings()') and t.tgtype = 21) <> 1 then
    raise exception 'DUR: fonksiyonun kipi, arama yolu ya da tetikleyicisi beklenen biçimde değil';
  end if;
end
$koruma$;

-- ---- 20270616000002_notification_audit_fix ------------------------------------------------
create or replace function public.audit_notification_settings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fields text[] := '{}';
begin
  if tg_op = 'INSERT' then
    v_fields := array['notify_new_lead', 'notify_emails'];
  else
    if new.notify_new_lead is distinct from old.notify_new_lead then v_fields := array_append(v_fields, 'notify_new_lead'); end if;
    if new.emails is distinct from old.emails then v_fields := array_append(v_fields, 'notify_emails'); end if;
  end if;
  if cardinality(v_fields) > 0 then
    perform public.write_audit(new.organization_id, 'settings.updated', 'settings', new.organization_id::text, null,
      jsonb_build_object('fields', to_jsonb(v_fields)));
  end if;
  return null;
end;
$$;
-- ---- gövde sonu

do $kontrol$
begin
  if coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.audit_notification_settings()')), 'yok') <> 'bdf2cad181af77026e54555d3fcc6848' or not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.audit_notification_settings()') and p.prosecdef and p.proconfig = array['search_path=""']) or (select count(*) from pg_trigger t where t.tgrelid = to_regclass('public.organization_notification_settings') and not t.tgisinternal and t.tgname = 'audit_notification_settings' and t.tgenabled = 'O' and t.tgfoid = to_regprocedure('public.audit_notification_settings()') and t.tgtype = 21) <> 1 then
    raise exception 'KONTROL: gövde, kip, arama yolu ya da tetikleyici beklenen değil; işlem geri alınıyor';
  end if;
  if (select ozellik from bn_once) is distinct from (select concat_ws(' · ', 'sahip ' || pg_get_userbyid(p.proowner), case when p.prosecdef then 'definer' else 'invoker' end, coalesce(array_to_string(p.proconfig, ','), 'ayar yok'), coalesce(p.proacl::text, 'varsayılan yetki')) from pg_proc p where p.oid = to_regprocedure('public.audit_notification_settings()')) then
    raise exception 'KONTROL: fonksiyonun sahibi ya da yetkisi değişti; işlem geri alınıyor';
  end if;
  if (select sayilar from bn_once) is distinct from (select concat_ws(' / ', (select count(*) from public.organizations), (select count(*) from public.properties), (select count(*) from public.customers), (select count(*) from public.leads), (select count(*) from public.tasks), (select count(*) from public.appointments), (select count(*) from public.organization_notification_settings))) then
    raise exception 'KONTROL: kayıt sayıları işlem sırasında değişti; işlem geri alınıyor, yeniden deneyin';
  end if;
end
$kontrol$;

commit;
