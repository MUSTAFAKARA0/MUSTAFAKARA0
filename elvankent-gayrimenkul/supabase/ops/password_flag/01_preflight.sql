-- =============================================================================
-- Bayrak yalnız sunucuda (supabase/pending/20270614000003_password_flag_server_only.sql, G-SEC-11 C-1, PF) — 1/5 ÖN KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Çıktı geri dönüş (05) sonrası birebir aynı olmalı. Kişisel veri yazdırmaz.
-- =============================================================================
with
v as (
  select case when to_regprocedure('public.karay_schema_version()') is null then null
              else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1)
         end as surum
),
fn as (select p.prosrc, p.prosecdef, p.proconfig from pg_proc p
        where p.oid = to_regprocedure('public.clear_password_change_required()'))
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
  select 4, 'Gerekli: clear_password_change_required() ve profiles.password_change_required',
         (exists (select 1 from fn)
            and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'password_change_required'))::text,
         case when exists (select 1 from fn)
                and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'password_change_required')
              then 'TAMAM' else 'DUR: gerekli nesne yok (20260926000007 eksik)' end
  union all
  select 5, 'Fonksiyon: security definer, boş search_path, gövde incelenen sürümle aynı (md5)',
         coalesce((select case when prosecdef then 'definer' else 'invoker' end || ' · ' || coalesce(array_to_string(proconfig, ','), 'ayar yok') || ' · ' || md5(btrim(regexp_replace(prosrc, '\s+', ' ', 'g'))) from fn), 'yok'),
         case when exists (select 1 from fn where prosecdef and proconfig @> array['search_path=""'] and md5(btrim(regexp_replace(prosrc, '\s+', ' ', 'g'))) = 'b3fbb383f5ec90062877ddb05907b54e')
              then 'TAMAM' else 'DUR: fonksiyon gövdesi / öznitelikleri beklenen değil — elle incele' end
  union all
  select 6, 'Sunucu anahtarı (service_role) çağırabilir',
         case when exists (select 1 from fn) then has_function_privilege('service_role', 'public.clear_password_change_required()', 'execute')::text else 'yok' end,
         case when exists (select 1 from fn) and has_function_privilege('service_role', 'public.clear_password_change_required()', 'execute') then 'TAMAM'
              else 'BİLGİ: service_role yetkisi yok; 03 verir' end
  union all
  select 7, 'PF uygulanmış mı — oturum kullanıcısı (authenticated) çağırabiliyor mu  [KAYDET]',
         case when exists (select 1 from fn) then has_function_privilege('authenticated', 'public.clear_password_change_required()', 'execute')::text else 'yok' end,
         case when not exists (select 1 from fn) then 'DUR: fonksiyon yok'
              when has_function_privilege('authenticated', 'public.clear_password_change_required()', 'execute')
              then 'TAMAM (henüz uygulanmamış: açık; 05 sonrası da açık olmalı)'
              else 'BİLGİ: zaten kapalı (PF uygulanmış); 03 yeniden uygular (zararsız)' end
) kontroller
order by sira;
