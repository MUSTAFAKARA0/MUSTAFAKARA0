-- =============================================================================
-- Şifre değişikliği bekleyen oturuma veritabanı kapısı (supabase/pending/20270614000004_password_flag_db_gate.sql, G-SEC-11 C-2, PG) — 1/5 ÖN KONTROL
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
f as (
  select (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.user_org_ids(text)')) as u,
         (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.set_require_admin_mfa(uuid,boolean)')) as m,
         (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.user_org_ids(text)'), to_regprocedure('public.set_require_admin_mfa(uuid,boolean)')) and p.prosecdef and p.proconfig @> array['search_path=""']) as definer,
         coalesce((select string_agg(coalesce(r.rolname, 'PUBLIC'), ',' order by coalesce(r.rolname, 'PUBLIC') collate "C")
                    from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
                    left join pg_roles r on r.oid = x.grantee
                   where p.oid = to_regprocedure('public.user_org_ids(text)') and coalesce(r.rolname, 'PUBLIC') in ('anon', 'authenticated', 'service_role', 'PUBLIC')), 'yok') as yu,
         coalesce((select string_agg(coalesce(r.rolname, 'PUBLIC'), ',' order by coalesce(r.rolname, 'PUBLIC') collate "C")
                    from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
                    left join pg_roles r on r.oid = x.grantee
                   where p.oid = to_regprocedure('public.set_require_admin_mfa(uuid,boolean)') and coalesce(r.rolname, 'PUBLIC') in ('anon', 'authenticated', 'service_role', 'PUBLIC')), 'yok') as ym,
         exists (select 1 from pg_policy where polrelid = to_regclass('public.site_configs') and polname = 'site_configs_password_gate' and not polpermissive and polcmd = 'r' and pg_get_expr(polqual, polrelid) like '%password_change_required%') as pol,
         not coalesce(has_function_privilege('authenticated', to_regprocedure('public.clear_password_change_required()'), 'execute') or has_function_privilege('anon', to_regprocedure('public.clear_password_change_required()'), 'execute'), true) as pf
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
  select 4, 'Gerekli: profiles.password_change_required sütunu',
         (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'password_change_required'))::text,
         case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'password_change_required')
              then 'TAMAM' else 'DUR: sütun yok' end
  union all
  select 5, 'user_org_ids(text) gövde özeti (md5)  [KAYDET]', coalesce((select u from f), 'yok'),
         case (select u from f) when '87e693c52913e55ed169f0bce20bd182' then 'TAMAM (20260928000002 tanımı; henüz uygulanmamış)'
              when '579fbe04b84066e3518119d75c668a22' then 'BİLGİ: PG tanımı zaten uygulanmış; 03 yeniden kurar (zararsız)'
              else 'DUR: beklenmeyen tanım — elle incele' end
  union all
  select 6, 'set_require_admin_mfa(uuid,boolean) gövde özeti (md5)  [KAYDET]', coalesce((select m from f), 'yok'),
         case (select m from f) when '76509f39cc8a8d9052c2b3bf0af6a246' then 'TAMAM (20260928000002 tanımı; henüz uygulanmamış)'
              when '1e51186558969618cc045009c32623d9' then 'BİLGİ: PG tanımı zaten uygulanmış; 03 yeniden kurar (zararsız)'
              else 'DUR: beklenmeyen tanım — elle incele' end
  union all
  select 7, 'İki fonksiyon: security definer, boş search_path; yürütme yetkileri beklenen',
         (select definer from f)::text || ' / 2 · ' || (select yu from f) || ' · ' || (select ym from f),
         case when (select definer from f) = 2 and (select yu from f) = 'anon,authenticated,service_role' and (select ym from f) = 'authenticated,service_role'
              then 'TAMAM' else 'DUR: öznitelik ya da yetki beklenen değil — elle incele' end
  union all
  select 8, 'site_configs tablosu var; kısıtlayıcı politika kurulu mu  [KAYDET]', (to_regclass('public.site_configs') is not null)::text || ' · ' || (select pol from f)::text,
         case when to_regclass('public.site_configs') is null then 'DUR: tablo yok (20260930000002 eksik)'
              when (select pol from f) then 'BİLGİ: zaten kurulu' else 'TAMAM (henüz yok; 05 sonrası da yok olmalı)' end
  union all
  select 9, 'Ön koşul: password_flag (20270614000003) uygulanmış', (select pf from f)::text,
         case when (select pf from f) then 'TAMAM' else 'DUR: önce password_flag runbook''u (20270614000003)' end
  union all
  select 10, 'Şifre değişikliği bekleyen etkin üye sayısı (uygulanınca bu kişiler şifre belirleyene kadar ofis verisine erişemez)',
         (select count(distinct m.user_id) from public.organization_members m join public.profiles p on p.id = m.user_id
           where m.status = 'active' and p.password_change_required)::text, 'BİLGİ'
) kontroller
order by sira;
