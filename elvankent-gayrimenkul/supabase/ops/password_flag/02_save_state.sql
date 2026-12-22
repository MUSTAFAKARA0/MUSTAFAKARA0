-- =============================================================================
-- Bayrak yalnız sunucuda (supabase/pending/20270614000003_password_flag_server_only.sql, G-SEC-11 C-1, PF) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Yalnız yetki listesi ve sayı yazar (kimlik, e-posta, kişisel veri yok). 04 ile karşılaştırılır: 3. satır değişmemeli.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET şema sürümü' as ad,
         case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok'
              else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end as deger
  union all
  select 2, 'KAYDET clear_password_change_required() yürütme yetkileri (PUBLIC / anon / authenticated / service_role)',
         coalesce((select string_agg(coalesce(r.rolname, 'PUBLIC') || ':' || x.privilege_type, ',' order by coalesce(r.rolname, 'PUBLIC'))
                     from pg_proc p
                     cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
                     left join pg_roles r on r.oid = x.grantee
                    where p.oid = to_regprocedure('public.clear_password_change_required()')
                      and coalesce(r.rolname, 'PUBLIC') in ('anon', 'authenticated', 'service_role', 'PUBLIC')), 'yok')
  union all
  select 3, 'KAYDET şifre değişikliği bekleyen hesap sayısı (bu betik DEĞİŞTİRMEZ)',
         (select count(*) from public.profiles where password_change_required)::text
) durum
order by sira;
