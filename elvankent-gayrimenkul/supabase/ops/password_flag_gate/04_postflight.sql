-- =============================================================================
-- Şifre değişikliği bekleyen oturuma veritabanı kapısı (supabase/pending/20270614000004_password_flag_db_gate.sql, G-SEC-11 C-2, PG) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Beklenen: 1–3 ve 6 TAMAM; 4–5 BİLGİ (02'nin 4. satırıyla aynı sayı olmalı).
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
  select 1 as sira, 'user_org_ids(text) gövde özeti (md5)' as kontrol, coalesce((select u from f), 'yok') as deger,
         case when (select u from f) = '579fbe04b84066e3518119d75c668a22' then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'set_require_admin_mfa(uuid,boolean) gövde özeti (md5)', coalesce((select m from f), 'yok'),
         case when (select m from f) = '1e51186558969618cc045009c32623d9' then 'TAMAM' else 'HATA' end
  union all
  select 3, 'Öznitelikler ve yürütme yetkileri değişmedi (02 satır 3 ile aynı)',
         (select definer from f)::text || ' / 2 · ' || (select yu from f) || ' / ' || (select ym from f),
         case when (select definer from f) = 2 and (select yu from f) = 'anon,authenticated,service_role' and (select ym from f) = 'authenticated,service_role' then 'TAMAM' else 'HATA' end
  union all
  select 6, 'site_configs kısıtlayıcı okuma politikası', (select pol from f)::text, case when (select pol from f) then 'TAMAM' else 'HATA' end
  union all
  select 4, 'Şifre değişikliği bekleyen hesap sayısı (02 ile aynı olmalı)', (select count(*) from public.profiles where password_change_required)::text, 'BİLGİ'
  union all
  select 5, 'karay_schema_version() (değişmemeli)', coalesce((select surum from v), 'fonksiyon yok'), 'BİLGİ'
) kontroller
order by sira;
