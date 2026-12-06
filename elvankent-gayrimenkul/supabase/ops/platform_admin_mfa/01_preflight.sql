-- =============================================================================
-- Platform yöneticisi MFA zorunluluğu (supabase/pending/20261206000001_platform_admin_mfa.sql, P1-A, K) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
with
v as (
  select case when to_regprocedure('public.karay_schema_version()') is null then null
              else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1)
         end as surum
)
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)'
              else 'demo işareti yok' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu? Vercel''deki NEXT_PUBLIC_SUPABASE_URL ile panelden karşılaştırın' as durum
  union all
  select 2, 'Sunucu / rol', current_database() || ' · PostgreSQL ' || current_setting('server_version') || ' · rol ' || current_user, 'BİLGİ'
  union all
  select 3, 'Şema sürümü — karay_schema_version()  [KAYDET]', coalesce((select surum from v), 'fonksiyon yok'),
         case when (select surum from v) is null then 'DUR: fonksiyon yok — önceki migration''lar eksik (PRODUCTION_MIGRATION.md)'
              when (select surum from v) < '20261018000001' then 'DUR: şema eski — önce 20261018000001''e kadar migration''lar'
              when (select surum from v) = '20261018000001' then 'TAMAM (beklenen sürüm; bu betik sürümü DEĞİŞTİRMEZ)'
              else 'BİLGİ: şema daha yeni; bu betik sürümü değiştirmez' end
  union all
  select 4, 'Gerekli: session_aal(), user_has_mfa(), platform_settings, profiles',
         (to_regprocedure('public.session_aal()') is not null and to_regprocedure('public.user_has_mfa()') is not null
            and to_regclass('public.platform_settings') is not null and to_regclass('public.profiles') is not null)::text,
         case when to_regprocedure('public.session_aal()') is not null and to_regprocedure('public.user_has_mfa()') is not null
                and to_regclass('public.platform_settings') is not null and to_regclass('public.profiles') is not null
              then 'TAMAM' else 'DUR: gerekli nesne yok (M/20260928000002_stage3_mfa.sql)' end
  union all
  select 5, 'K uygulanmış mı — require_platform_admin_mfa sütunu  [KAYDET]', (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings' and column_name = 'require_platform_admin_mfa'))::text,
         case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings' and column_name = 'require_platform_admin_mfa') then 'BİLGİ: zaten var; 03 yeniden kurar (zararsız)' else 'TAMAM (henüz yok; 05 sonrası da yok olmalı)' end
  union all
  select 6, 'is_super_admin() gövde özeti (md5)  [KAYDET]', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.is_super_admin()')), 'yok'),
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.is_super_admin()')) = 'ac5589f83a1ef3dd8beea13f8709ecee' then 'TAMAM (M/20260928000002 tanımı)'
              when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.is_super_admin()')) = '2baa7297a315c26d2ec7263cb98d1c5b' then 'BİLGİ: K tanımı zaten uygulanmış'
              when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.is_super_admin()')) is null then 'DUR: is_super_admin() yok'
              else 'UYARI: beklenmeyen tanım — 03 bunu K tanımıyla değiştirir; 05 M/20260928000002 tanımına döner' end
  union all
  select 7, 'Süper admin hesabı / doğrulanmış MFA faktörü olan süper admin (yalnız sayı)',
         (select count(*) from public.profiles where is_super_admin)::text || ' / '
           || (select count(*) from public.profiles p where p.is_super_admin
                 and exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified'))::text,
         case when (select count(*) from public.profiles p where p.is_super_admin
                      and not exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified')) = 0
              then 'TAMAM'
              else 'DUR: faktörsüz süper admin var — önce MFA kurun (README 1. adım); kurulmadan uygulanırsa şifreyi bilen kişi kendi kodunu kurabilir' end
) kontroller
order by sira;
