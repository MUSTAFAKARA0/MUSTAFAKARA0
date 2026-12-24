-- =============================================================================
-- Platform bilgisi ve marka deposu (PB) (supabase/pending/20270615000004_platform_exposure.sql) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Beklenen: HATA satırı yok, 1. satır TAMAM.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'org_plan yeni gövde' as kontrol,
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.org_plan(uuid)')), 'yok') as deger,
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.org_plan(uuid)')) = '2ae778f9dc21d7075d5de949afa6b854' then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'platform_record_payment_event: sunucu çağırabilir / oturum çağırabilir',
         coalesce(has_function_privilege('service_role', to_regprocedure('public.platform_record_payment_event(uuid,text,text,public.payment_event_status,timestamp with time zone,numeric,public.currency_code)'), 'execute'), false)::text || ' / ' || coalesce(has_function_privilege('authenticated', to_regprocedure('public.platform_record_payment_event(uuid,text,text,public.payment_event_status,timestamp with time zone,numeric,public.currency_code)'), 'execute'), false)::text,
         case when coalesce(has_function_privilege('service_role', to_regprocedure('public.platform_record_payment_event(uuid,text,text,public.payment_event_status,timestamp with time zone,numeric,public.currency_code)'), 'execute'), false) and not coalesce(has_function_privilege('authenticated', to_regprocedure('public.platform_record_payment_event(uuid,text,text,public.payment_event_status,timestamp with time zone,numeric,public.currency_code)'), 'execute'), false) then 'TAMAM' else 'HATA' end
  union all
  select 3, 'site_configs oturum kuralı',
         (select count(*) from pg_policies x where x.schemaname = 'public' and x.tablename = 'site_configs' and x.policyname = 'site_configs_session_gate' and x.permissive = 'RESTRICTIVE' and x.cmd = 'SELECT')::text,
         case when (select count(*) from pg_policies x where x.schemaname = 'public' and x.tablename = 'site_configs' and x.policyname = 'site_configs_session_gate' and x.permissive = 'RESTRICTIVE' and x.cmd = 'SELECT') = 1 then 'TAMAM' else 'HATA' end
  union all
  select 4, 'branding_upload_allowed gövdesi ve iki depolama kuralı',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.branding_upload_allowed(text)')), 'yok') || ' · ' || (select count(*) from pg_policies x where x.schemaname = 'storage' and x.tablename = 'objects' and x.policyname in ('branding_insert', 'branding_update') and x.with_check like '%branding_upload_allowed%')::text,
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.branding_upload_allowed(text)')) = '11ac5ef4e68811b2a8d4dc4f7e50a110' and (select count(*) from pg_policies x where x.schemaname = 'storage' and x.tablename = 'objects' and x.policyname in ('branding_insert', 'branding_update') and x.with_check like '%branding_upload_allowed%') = 2 then 'TAMAM' else 'HATA' end
  union all
  select 5, 'Bir ofisteki en çok marka dosyası (sınır 200)',
         (select coalesce(max(n), 0) from (select count(*) as n from storage.objects o where o.bucket_id = 'branding' and o.name like 'organizations/%' group by split_part(o.name, '/', 2)) x)::text,
         'BİLGİ'
) kontroller
order by sira;
