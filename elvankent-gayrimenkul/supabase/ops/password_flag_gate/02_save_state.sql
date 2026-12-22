-- =============================================================================
-- Şifre değişikliği bekleyen oturuma veritabanı kapısı (supabase/pending/20270614000004_password_flag_db_gate.sql, G-SEC-11 C-2, PG) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Yalnız özet ve sayı yazar (kimlik, e-posta, kişisel veri yok). 04 ile karşılaştırılır: 3–4. satır değişmemeli.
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
select sira, ad, deger from (
  select 1 as sira, 'KAYDET şema sürümü' as ad, coalesce((select surum from v), 'fonksiyon yok') as deger
  union all
  select 2, 'KAYDET gövde özetleri (user_org_ids / set_require_admin_mfa)', coalesce((select u from f), 'yok') || ' / ' || coalesce((select m from f), 'yok')
  union all
  select 3, 'KAYDET yürütme yetkileri (user_org_ids / set_require_admin_mfa)', (select yu from f) || ' / ' || (select ym from f)
  union all
  select 4, 'KAYDET şifre değişikliği bekleyen hesap sayısı (bu betik DEĞİŞTİRMEZ)', (select count(*) from public.profiles where password_change_required)::text
) durum
order by sira;
