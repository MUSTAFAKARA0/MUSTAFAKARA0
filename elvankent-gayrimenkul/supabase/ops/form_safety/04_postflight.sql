-- =============================================================================
-- Formlar ve hız sınırları (FS) (supabase/pending/20270615000002_form_safety.sql) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Beklenen: HATA satırı yok, 1. satır TAMAM.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'submit_lead yeni gövde' as kontrol,
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)')), 'yok') as deger,
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)')) = '98a94b1ff8158d1db4dfe5b2aa04ee99' then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'submit_search_request yeni gövde',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_search_request(uuid,text,text,text,text,jsonb,boolean,boolean,uuid,text,text)')), 'yok'),
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_search_request(uuid,text,text,text,text,jsonb,boolean,boolean,uuid,text,text)')) = 'e442bfa2a210dc40448bf1d4d7e5adff' then 'TAMAM' else 'HATA' end
  union all
  select 3, 'submit_platform_lead yeni gövde',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_platform_lead(text,text,text,text,text,text,text,boolean,text,text)')), 'yok'),
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_platform_lead(text,text,text,text,text,text,text,boolean,text,text)')) = '091dddf50503ad2668a4e7be50d9d2c6' then 'TAMAM' else 'HATA' end
  union all
  select 4, 'auth_password_reset_allowed yeni gövde',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.auth_password_reset_allowed(text,text)')), 'yok'),
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.auth_password_reset_allowed(text,text)')) = '5d49104424cb7066aa39b6caa509a6f7' then 'TAMAM' else 'HATA' end
  union all
  select 5, 'Dört fonksiyon security definer ve yalnız sunucuya açık',
         (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)'), to_regprocedure('public.submit_search_request(uuid,text,text,text,text,jsonb,boolean,boolean,uuid,text,text)'), to_regprocedure('public.submit_platform_lead(text,text,text,text,text,text,text,boolean,text,text)'), to_regprocedure('public.auth_password_reset_allowed(text,text)')) and p.prosecdef and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute') and has_function_privilege('service_role', p.oid, 'execute'))::text,
         case when (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)'), to_regprocedure('public.submit_search_request(uuid,text,text,text,text,jsonb,boolean,boolean,uuid,text,text)'), to_regprocedure('public.submit_platform_lead(text,text,text,text,text,text,text,boolean,text,text)'), to_regprocedure('public.auth_password_reset_allowed(text,text)')) and p.prosecdef and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute') and has_function_privilege('service_role', p.oid, 'execute')) = 4 then 'TAMAM' else 'HATA' end
  union all
  select 6, 'Müşteri / talep sayısı (arada kayıt gelmediyse 02 ile AYNI)',
         (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text,
         'BİLGİ'
) kontroller
order by sira;
