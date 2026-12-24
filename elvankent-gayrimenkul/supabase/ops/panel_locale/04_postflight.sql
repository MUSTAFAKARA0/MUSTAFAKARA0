-- =============================================================================
-- Panel dili (supabase/pending/20270617000002_panel_locale.sql, PD) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f 04_postflight.sql
-- Beklenen: 1–3 TAMAM; 4, 02'nin 1. satırıyla AYNI; 5 uygulama anında 0.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Sütun: metin, boş olabilir, yalnız tr / en' as kontrol,
         coalesce((select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = to_regclass('public.profiles') and c.conname = 'profiles_panel_locale'), 'yok') as deger,
         case when exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.profiles') and a.attname = 'panel_locale' and not a.attisdropped and a.atttypid = 'text'::regtype and not a.attnotnull) and exists (select 1 from pg_constraint c where c.conrelid = to_regclass('public.profiles') and c.conname = 'profiles_panel_locale' and c.convalidated) then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Oturum kullanıcısının güncelleyebildiği sütunlar', coalesce((select string_agg(a.attname, ', ' order by a.attname) from pg_attribute a where a.attrelid = to_regclass('public.profiles') and a.attnum > 0 and not a.attisdropped and has_column_privilege('authenticated', a.attrelid, a.attnum, 'update')), 'yok'),
         case when coalesce((select string_agg(a.attname, ', ' order by a.attname) from pg_attribute a where a.attrelid = to_regclass('public.profiles') and a.attnum > 0 and not a.attisdropped and has_column_privilege('authenticated', a.attrelid, a.attnum, 'update')), 'yok') = 'full_name, panel_locale, phone' then 'TAMAM' else 'HATA' end
  union all
  select 3, 'Politikalar (değişmemeli) ve anonim erişim', coalesce((select string_agg(polname, ', ' order by polname) from pg_policy where polrelid = to_regclass('public.profiles')), 'yok'),
         case when (select a.attnum from pg_attribute a where a.attrelid = to_regclass('public.profiles') and a.attname = 'panel_locale' and not a.attisdropped) is not null and not coalesce(has_column_privilege('anon', to_regclass('public.profiles'), (select a.attnum from pg_attribute a where a.attrelid = to_regclass('public.profiles') and a.attname = 'panel_locale' and not a.attisdropped), 'select'), true)
               and exists (select 1 from pg_class c where c.oid = to_regclass('public.profiles') and c.relrowsecurity) then 'TAMAM' else 'HATA' end
  union all
  select 4, 'Profil sayısı (02 satır 1)', (select count(*)::text from public.profiles), 'BİLGİ: değişmemeli'
  union all
  select 5, 'Kayıtlı seçim sayısı', case when (select a.attnum from pg_attribute a where a.attrelid = to_regclass('public.profiles') and a.attname = 'panel_locale' and not a.attisdropped) is null then 'sütun yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select count(panel_locale) as n from public.profiles', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ'
  union all
  select 6, 'karay_schema_version() (değişmemeli)', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ'
) kontroller
order by sira;
