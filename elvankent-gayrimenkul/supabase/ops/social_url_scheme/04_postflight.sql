-- =============================================================================
-- Sosyal bağlantı şeması: yalnız http(s) (supabase/pending/20270614000002_social_url_scheme.sql, SU) — M-01 — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- 1. satır TAMAM olmalı.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'organization_settings_social_url_guard: definer, istemci çalıştıramaz, gövde özeti · tetikleyici (ekleme ve altı sütunun güncellenmesinden önce, satır başına)' as kontrol,
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.organization_settings_social_url_guard()')), 'yok') as deger,
         case when (to_regprocedure('public.organization_settings_social_url_guard()') is not null and (select prosecdef from pg_proc where oid = to_regprocedure('public.organization_settings_social_url_guard()')) and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.organization_settings_social_url_guard()')), 'yok') = '65b0a7e005f56343d3693ab609e285d3' and (select count(*) from pg_trigger t where t.tgname = 'organization_settings_social_url_guard' and not t.tgisinternal and t.tgrelid = to_regclass('public.organization_settings') and t.tgenabled = 'O' and t.tgtype = 23) = 1 and not has_function_privilege('anon', to_regprocedure('public.organization_settings_social_url_guard()'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.organization_settings_social_url_guard()'), 'execute')) then 'TAMAM' else 'HATA: beklenen durum değil (05 ile geri alın ya da inceleyin)' end as durum
  union all
  select 2, 'Kurala uymayan sosyal bağlantısı olan ofis sayısı (02 satır 2 ile AYNI olmalı; 03 veriyi değiştirmez)', (select count(*) from public.organization_settings s where exists (select 1 from (values (s.instagram_url), (s.facebook_url), (s.x_url), (s.youtube_url), (s.linkedin_url), (s.tiktok_url)) v(u) where u is not null and u <> '' and u !~* '^https?://[^/?#[:space:][:cntrl:]<>"''`\\]+[^[:space:][:cntrl:]<>"''`\\]*$'))::text, 'BİLGİ'
  union all
  select 3, 'karay_schema_version() (değişmemeli)', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ'
) kontroller
order by sira;
