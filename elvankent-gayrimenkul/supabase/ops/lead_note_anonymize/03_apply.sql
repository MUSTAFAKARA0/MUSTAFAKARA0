-- =============================================================================
-- KVKK: anonimleştirilen müşterinin talep kayıp notu — 3/5 UYGULAMA: supabase/pending/20270614000001_lead_note_anonymize.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Bir fonksiyon ve leads üzerinde bir tetikleyici eklenir (kısa süreli tablo kilidi; lock_timeout 3 sn). VERİ: yalnız
-- anonimleştirilmiş müşterilerin taleplerindeki lost_note boşaltılır (02 satır 3 kadar satır); geri getirilemez.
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
  if not ((select count(*) from pg_attribute a where a.attrelid = to_regclass('public.leads') and a.attname = 'lost_note' and not a.attisdropped) = 1 and (select count(*) from pg_trigger t where t.tgname = 'leads_stage_guard' and not t.tgisinternal and t.tgrelid = to_regclass('public.leads')) = 1 and to_regprocedure('public.crm_anonymize_customer(uuid)') is not null) then
    raise exception 'DUR: ön koşul eksik — önce customer_management ve sales_pipeline uygulanmalı';
  end if;
end
$koruma$;

-- ---- 20270614000001_lead_note_anonymize ------------------------------------------------
create or replace function public.leads_lost_note_scrub()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Tanımlayıcı: danışmanın göremediği müşteri kaydı da (RLS) denetlenir
  if new.lost_note is not null
     and exists (select 1 from public.customers c where c.id = new.customer_id and c.anonymized_at is not null) then
    new.lost_note := null;
  end if;
  return new;
end;
$$;
revoke all on function public.leads_lost_note_scrub() from public, anon, authenticated, service_role;

-- Ad sırası: leads_stage_guard (notu eski değerine geri koyar) ve diğer leads_* korumalarından SONRA çalışır
drop trigger if exists zz_lead_lost_note_scrub on public.leads;
create trigger zz_lead_lost_note_scrub before update on public.leads
  for each row execute function public.leads_lost_note_scrub();

-- Önceden anonimleştirilmiş müşterilerin talep notları (tetikleyici boşaltır; yalnız notu olan satırlar)
update public.leads l set lost_note = null
 where l.lost_note is not null
   and exists (select 1 from public.customers c where c.id = l.customer_id and c.anonymized_at is not null);

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not (to_regprocedure('public.leads_lost_note_scrub()') is not null and (select prosecdef from pg_proc where oid = to_regprocedure('public.leads_lost_note_scrub()')) and coalesce((select array_to_string(proconfig, ',') from pg_proc where oid = to_regprocedure('public.leads_lost_note_scrub()')), '') = 'search_path=""' and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.leads_lost_note_scrub()')), 'yok') = '9f2f73d2d117ef9e6dfc1032a49017db' and (select count(*) from pg_trigger t where t.tgname = 'zz_lead_lost_note_scrub' and not t.tgisinternal and t.tgrelid = to_regclass('public.leads') and t.tgenabled = 'O' and t.tgtype = 19) = 1 and not has_function_privilege('anon', to_regprocedure('public.leads_lost_note_scrub()'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.leads_lost_note_scrub()'), 'execute')) then
    raise exception 'KONTROL: fonksiyon, gövde özeti, tetikleyici ya da yetkiler beklenen değil; işlem geri alınıyor';
  end if;
  if (select count(*) from public.leads l where l.lost_note is not null and exists (select 1 from public.customers c where c.id = l.customer_id and c.anonymized_at is not null)) <> 0 then
    raise exception 'KONTROL: anonim müşterinin notu olan talep kaldı; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

select (select count(*) from public.leads) as talep_sayisi, (select count(*) from public.leads l where l.lost_note is not null and exists (select 1 from public.customers c where c.id = l.customer_id and c.anonymized_at is not null)) as anonim_notlu_talep;
