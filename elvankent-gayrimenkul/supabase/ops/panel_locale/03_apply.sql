-- =============================================================================
-- Panel dili — 3/5 UYGULAMA: supabase/pending/20270617000002_panel_locale.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
--   Supabase SQL Editor: dosyanın TAMAMI tek sorgu olarak Run · psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 03_apply.sql
-- profiles tablosunda kısa kilit alır (lock_timeout 3 sn; 55P03 gelirse iz kalmaz, yeniden denenir). Tekrar çalıştırılabilir.
-- Geri dönüş: 05.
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
  if not exists (select 1 from pg_policy p where p.polrelid = to_regclass('public.profiles') and p.polname = 'profiles_update_self' and p.polcmd = 'w')
     or not exists (select 1 from pg_class c where c.oid = to_regclass('public.profiles') and c.relrowsecurity) then
    raise exception 'DUR: profiles beklenen durumda değil (satır güvenliği ya da profiles_update_self yok)';
  end if;
  if (select a.attnum from pg_attribute a where a.attrelid = to_regclass('public.profiles') and a.attname = 'panel_locale' and not a.attisdropped) is not null
     and not (exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.profiles') and a.attname = 'panel_locale' and not a.attisdropped and a.atttypid = 'text'::regtype and not a.attnotnull) and exists (select 1 from pg_constraint c where c.conrelid = to_regclass('public.profiles') and c.conname = 'profiles_panel_locale' and c.convalidated)) then
    raise exception 'DUR: aynı adlı beklenmeyen sütun var; üzerine yazılmaz';
  end if;
end
$koruma$;

-- ---- 20270617000002_panel_locale ----------------------------------------------
alter table public.profiles
  add column if not exists panel_locale text
    constraint profiles_panel_locale check (panel_locale in ('tr', 'en'));

comment on column public.profiles.panel_locale is
  'Kişinin panel dili (tr, en). Boş = seçim yapılmadı, panel Türkçedir. Ofis sitesinin dilinden bağımsızdır.';

-- Kişi yalnız KENDİ satırını günceller (profiles_update_self); sütun yetkisi full_name ve phone ile aynı biçimdedir
grant update (panel_locale) on public.profiles to authenticated;

notify pgrst, 'reload schema';
-- ---- gövde sonu ----------------------------------------------

do $kontrol$
begin
  if not (exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.profiles') and a.attname = 'panel_locale' and not a.attisdropped and a.atttypid = 'text'::regtype and not a.attnotnull) and exists (select 1 from pg_constraint c where c.conrelid = to_regclass('public.profiles') and c.conname = 'profiles_panel_locale' and c.convalidated)) or not has_column_privilege('authenticated', 'public.profiles', 'panel_locale', 'update')
     or has_column_privilege('authenticated', 'public.profiles', 'is_super_admin', 'update')
     or has_column_privilege('anon', 'public.profiles', 'panel_locale', 'select') then
    raise exception 'KONTROL: sütun ya da yetkiler beklendiği gibi değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
