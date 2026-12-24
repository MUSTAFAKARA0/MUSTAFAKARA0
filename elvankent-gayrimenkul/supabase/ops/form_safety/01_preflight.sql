-- =============================================================================
-- Formlar ve hız sınırları (FS) (supabase/pending/20270615000002_form_safety.sql) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Geri dönüş (05) sonrası çıktı aynı olmalı. Yalnız sayı yazar; kişi, adres, koordinat yazmaz.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)' else 'İşaret yok (canlı ya da işaretsiz kopya)' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu?' as durum
  union all
  select 2, 'Şema sürümü — karay_schema_version()  [KAYDET]',
         (case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end),
         case when (case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end) = 'fonksiyon yok' or (case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end) < '20261018000001' then 'DUR: şema sürümü eski' else 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' end
  union all
  select 3, 'submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text) gövdesi  [KAYDET]',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)')), 'yok'),
         case (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)'))
              when 'eec0b1fea392406c75fc045255caaa3a' then 'TAMAM (20260926000007 tanımı)'
              when '98a94b1ff8158d1db4dfe5b2aa04ee99' then 'BİLGİ: zaten uygulanmış; 03 yeniden kurar'
              else 'DUR: beklenmeyen tanım (ön koşul modülü eksik ya da gövde farklı)' end
  union all
  select 4, 'submit_search_request(uuid,text,text,text,text,jsonb,boolean,boolean,uuid,text,text) gövdesi  [KAYDET]',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_search_request(uuid,text,text,text,text,jsonb,boolean,boolean,uuid,text,text)')), 'yok'),
         case (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_search_request(uuid,text,text,text,text,jsonb,boolean,boolean,uuid,text,text)'))
              when 'e42d1b755976bc57089b98af24c1ba3c' then 'TAMAM (20261222000001 tanımı)'
              when 'e442bfa2a210dc40448bf1d4d7e5adff' then 'BİLGİ: zaten uygulanmış; 03 yeniden kurar'
              else 'DUR: beklenmeyen tanım (ön koşul modülü eksik ya da gövde farklı)' end
  union all
  select 5, 'submit_platform_lead(text,text,text,text,text,text,text,boolean,text,text) gövdesi  [KAYDET]',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_platform_lead(text,text,text,text,text,text,text,boolean,text,text)')), 'yok'),
         case (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.submit_platform_lead(text,text,text,text,text,text,text,boolean,text,text)'))
              when 'b8af9ad1a47033e43c6517f8d62e2fa5' then 'TAMAM (20261002000001 tanımı)'
              when '091dddf50503ad2668a4e7be50d9d2c6' then 'BİLGİ: zaten uygulanmış; 03 yeniden kurar'
              else 'DUR: beklenmeyen tanım (ön koşul modülü eksik ya da gövde farklı)' end
  union all
  select 6, 'auth_password_reset_allowed(text,text) gövdesi  [KAYDET]',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.auth_password_reset_allowed(text,text)')), 'yok'),
         case (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.auth_password_reset_allowed(text,text)'))
              when 'b8f5f69f400886f92f50ad5cbbcfee80' then 'TAMAM (20261010000001 tanımı)'
              when '5d49104424cb7066aa39b6caa509a6f7' then 'BİLGİ: zaten uygulanmış; 03 yeniden kurar'
              else 'DUR: beklenmeyen tanım (ön koşul modülü eksik ya da gövde farklı)' end
  union all
  select 7, 'Dört fonksiyon yalnız sunucuya açık',
         (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)'), to_regprocedure('public.submit_search_request(uuid,text,text,text,text,jsonb,boolean,boolean,uuid,text,text)'), to_regprocedure('public.submit_platform_lead(text,text,text,text,text,text,text,boolean,text,text)'), to_regprocedure('public.auth_password_reset_allowed(text,text)')) and p.prosecdef and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute') and has_function_privilege('service_role', p.oid, 'execute'))::text,
         case when (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)'), to_regprocedure('public.submit_search_request(uuid,text,text,text,text,jsonb,boolean,boolean,uuid,text,text)'), to_regprocedure('public.submit_platform_lead(text,text,text,text,text,text,text,boolean,text,text)'), to_regprocedure('public.auth_password_reset_allowed(text,text)')) and p.prosecdef and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute') and has_function_privilege('service_role', p.oid, 'execute')) = 4 then 'TAMAM' else 'DUR: yetki beklenen değil' end
  union all
  select 8, 'Son 24 saatte web formuyla gelen talep',
         (select count(*) from public.leads where ip_hash is not null and created_at > now() - interval '24 hours')::text,
         'BİLGİ'
) kontroller
order by sira;
