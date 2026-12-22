-- =============================================================================
-- KVKK veri azaltma — 3/5 UYGULAMA: supabase/pending/20270614000005_privacy_minimize.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- İki tetikleyici fonksiyonu ve iki tetikleyici eklenir (kısa süreli tablo kilidi; lock_timeout 3 sn). VERİ: yalnız form
-- olaylarının session_hash değeri boşaltılır (02 satır 3 kadar satır); geri getirilemez. Denetim kayıtları değişmez.
-- KİLİT: property_events commit'e kadar yazmaya kapalıdır (sayaç ve form bekler). Tablo büyükse güncelleme 30 sn'yi aşar ve
-- işlemin TÜMÜ geri alınır. Trafiğin düşük olduğu saatte uygulayın.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 03_apply.sql
-- =============================================================================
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
  if not ((select count(*) from pg_attribute a where not a.attisdropped
              and ((a.attrelid = to_regclass('public.property_events') and a.attname in ('event_type', 'session_hash'))
                or (a.attrelid = to_regclass('public.audit_logs') and a.attname in ('actor_label', 'target_label')))) = 4) then
    raise exception 'DUR: gerekli sütun yok (önceki migration''lar eksik)';
  end if;
end
$koruma$;

-- ---- 20270614000005_privacy_minimize ------------------------------------------------
create or replace function public.property_events_contact_hash_drop()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Form olayı talebin IP özetini taşıyordu (leads.ip_hash ile aynı, günlük değişmeyen değer)
  new.session_hash := null;
  return new;
end;
$$;
revoke all on function public.property_events_contact_hash_drop() from public, anon, authenticated, service_role;

drop trigger if exists property_events_contact_hash_drop on public.property_events;
create trigger property_events_contact_hash_drop before insert or update on public.property_events
  for each row when (new.event_type in ('contact_form', 'appointment_request') and new.session_hash is not null)
  execute function public.property_events_contact_hash_drop();

-- Mevcut form olaylarındaki IP özetleri (olay, ilan ve zaman kalır; sayılar değişmez)
update public.property_events set session_hash = null
 where event_type in ('contact_form', 'appointment_request') and session_hash is not null;

create or replace function public.audit_logs_email_mask()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- maskEmail (src/lib/format.ts) ile aynı biçim: a***@ornek.com. left(): sütun sınırı 200 (maske metni uzatabilir).
  -- Alan adında nokta aranır: "x@y" gibi e-posta olmayan metin değişmez
  new.actor_label := left(regexp_replace(new.actor_label, '([^[:space:]@])[^[:space:]@]*@(?=[^[:space:]@]+\.[^[:space:]@])', '\1***@', 'g'), 200);
  new.target_label := left(regexp_replace(new.target_label, '([^[:space:]@])[^[:space:]@]*@(?=[^[:space:]@]+\.[^[:space:]@])', '\1***@', 'g'), 200);
  return new;
end;
$$;
revoke all on function public.audit_logs_email_mask() from public, anon, authenticated, service_role;

drop trigger if exists audit_logs_email_mask on public.audit_logs;
create trigger audit_logs_email_mask before insert on public.audit_logs
  for each row when (new.actor_label like '%@%' or new.target_label like '%@%')
  execute function public.audit_logs_email_mask();

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not ((select count(*) from pg_proc p where p.oid = to_regprocedure('public.property_events_contact_hash_drop()') and not p.prosecdef and p.proconfig @> array['search_path=""']
              and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = 'b0cc8740c04eb37e3bc809dd41a6984f') = 1
         and (select count(*) from pg_trigger t where t.tgname = 'property_events_contact_hash_drop' and not t.tgisinternal and t.tgrelid = to_regclass('public.property_events')
                and t.tgenabled = 'O' and t.tgtype = 23 and t.tgqual is not null and t.tgfoid = to_regprocedure('public.property_events_contact_hash_drop()')) = 1
         and not exists (select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
                          where p.oid = to_regprocedure('public.property_events_contact_hash_drop()') and x.grantee <> p.proowner)) then
    raise exception 'KONTROL: property_events_contact_hash_drop fonksiyonu, tetikleyicisi ya da yetkileri beklenen değil; işlem geri alınıyor';
  end if;
  if not ((select count(*) from pg_proc p where p.oid = to_regprocedure('public.audit_logs_email_mask()') and not p.prosecdef and p.proconfig @> array['search_path=""']
              and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = 'a9cf54764edf11d84704b8ad0aaa8a6a') = 1
         and (select count(*) from pg_trigger t where t.tgname = 'audit_logs_email_mask' and not t.tgisinternal and t.tgrelid = to_regclass('public.audit_logs')
                and t.tgenabled = 'O' and t.tgtype = 7 and t.tgqual is not null and t.tgfoid = to_regprocedure('public.audit_logs_email_mask()')) = 1
         and not exists (select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
                          where p.oid = to_regprocedure('public.audit_logs_email_mask()') and x.grantee <> p.proowner)) then
    raise exception 'KONTROL: audit_logs_email_mask fonksiyonu, tetikleyicisi ya da yetkileri beklenen değil; işlem geri alınıyor';
  end if;
  if (select count(*) from public.property_events where event_type in ('contact_form', 'appointment_request') and session_hash is not null) <> 0 then
    raise exception 'KONTROL: IP özeti taşıyan form olayı kaldı; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
