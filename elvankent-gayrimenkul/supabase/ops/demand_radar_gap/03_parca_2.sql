-- P5-3 DRG 03 · PARÇA 2/2 — sırayla çalıştırın; her parça tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin if not exists (select 1 from pg_proc where proname = 'crm_radar_gap' and pronamespace = 'public'::regnamespace) then raise exception 'DUR: önce PARÇA 1 çalıştırılmalı'; end if; end $sira$;




do $kontrol$
begin
  if not (to_regprocedure('public.crm_radar_gap(uuid,jsonb)') is not null) or not ((select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'crm_radar_gap') = 1
                and not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'crm_radar_gap'
                                  and (p.prosecdef or p.provolatile <> 's' or not coalesce(p.proconfig @> array['search_path=""'], false)
                                       or has_function_privilege('anon', p.oid, 'execute') or not has_function_privilege('authenticated', p.oid, 'execute')))) or not ((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_radar_gap(uuid,jsonb)')) is not distinct from 'e9e26bb9bee6c4401a18b944c42588af') then
    raise exception 'KONTROL: fonksiyon, güvenlik (invoker / stable / yetki) ya da gövde özeti beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;
commit;

select (to_regprocedure('public.crm_radar_gap(uuid,jsonb)') is not null) as crm_radar_gap_var, (select count(*) from public.plan_features) as paket_satiri;
