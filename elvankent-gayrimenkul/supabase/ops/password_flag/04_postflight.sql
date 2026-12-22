-- =============================================================================
-- Bayrak yalnız sunucuda (supabase/pending/20270614000003_password_flag_server_only.sql, G-SEC-11 C-1, PF) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Beklenen: 1–2 TAMAM; 3 BİLGİ (02'nin 3. satırıyla aynı sayı olmalı).
-- =============================================================================
with
fn as (select p.oid, p.prosrc, p.prosecdef, p.proconfig, p.proacl, p.proowner from pg_proc p
        where p.oid = to_regprocedure('public.clear_password_change_required()'))
select sira, kontrol, deger, durum from (
  select 1 as sira, 'clear_password_change_required(): security definer, boş search_path, gövde değişmedi (md5)' as kontrol,
         coalesce((select case when prosecdef then 'definer' else 'invoker' end || ' · ' || coalesce(array_to_string(proconfig, ','), 'ayar yok') || ' · ' || md5(btrim(regexp_replace(prosrc, '\s+', ' ', 'g'))) from fn), 'yok') as deger,
         case when exists (select 1 from fn where prosecdef and proconfig @> array['search_path=""'] and md5(btrim(regexp_replace(prosrc, '\s+', ' ', 'g'))) = 'b3fbb383f5ec90062877ddb05907b54e')
              then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Yetkiler: authenticated · anon · PUBLIC çağıramaz; service_role çağırır',
         case when not exists (select 1 from fn) then 'yok'
              else has_function_privilege('authenticated', 'public.clear_password_change_required()', 'execute')::text || ' · '
                   || has_function_privilege('anon', 'public.clear_password_change_required()', 'execute')::text || ' · '
                   || (select count(*) from fn cross join lateral aclexplode(coalesce(fn.proacl, acldefault('f', fn.proowner))) x where x.grantee = 0)::text || ' · '
                   || has_function_privilege('service_role', 'public.clear_password_change_required()', 'execute')::text end,
         case when exists (select 1 from fn)
                and not has_function_privilege('authenticated', 'public.clear_password_change_required()', 'execute')
                and not has_function_privilege('anon', 'public.clear_password_change_required()', 'execute')
                and not exists (select 1 from fn cross join lateral aclexplode(coalesce(fn.proacl, acldefault('f', fn.proowner))) x where x.grantee = 0)
                and has_function_privilege('service_role', 'public.clear_password_change_required()', 'execute')
              then 'TAMAM' else 'HATA' end
  union all
  select 3, 'Şifre değişikliği bekleyen hesap sayısı (02 ile aynı olmalı)',
         (select count(*) from public.profiles where password_change_required)::text, 'BİLGİ'
) kontroller
order by sira;
