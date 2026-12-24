-- =============================================================================
-- Platform bilgisi ve marka deposu (PB) (supabase/pending/20270615000004_platform_exposure.sql) — 1/5 ÖN KONTROL (KAPI)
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
  select 3, 'org_plan(uuid) gövdesi  [KAYDET]',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.org_plan(uuid)')), 'yok'),
         case (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.org_plan(uuid)'))
              when '2c003a00cf1dcb95257ba9addf5e994f' then 'TAMAM (20261025000002 tanımı)'
              when '2ae778f9dc21d7075d5de949afa6b854' then 'BİLGİ: zaten uygulanmış; 03 yeniden kurar'
              else 'DUR: beklenmeyen tanım (ön koşul modülü eksik ya da gövde farklı)' end
  union all
  select 4, 'platform_record_payment_event var; sunucu çağırabilir / oturum çağırabilir',
         coalesce(has_function_privilege('service_role', to_regprocedure('public.platform_record_payment_event(uuid,text,text,public.payment_event_status,timestamp with time zone,numeric,public.currency_code)'), 'execute'), false)::text || ' / ' || coalesce(has_function_privilege('authenticated', to_regprocedure('public.platform_record_payment_event(uuid,text,text,public.payment_event_status,timestamp with time zone,numeric,public.currency_code)'), 'execute'), false)::text,
         case when to_regprocedure('public.platform_record_payment_event(uuid,text,text,public.payment_event_status,timestamp with time zone,numeric,public.currency_code)') is null or not coalesce(has_function_privilege('service_role', to_regprocedure('public.platform_record_payment_event(uuid,text,text,public.payment_event_status,timestamp with time zone,numeric,public.currency_code)'), 'execute'), false) then 'DUR: subscription_entitlements uygulanmamış' else 'TAMAM' end
  union all
  select 5, 'Marka deposu yazma kuralları',
         (select count(*) from pg_policies x where x.schemaname = 'storage' and x.tablename = 'objects' and x.policyname in ('branding_insert', 'branding_update'))::text,
         case when (select count(*) from pg_policies x where x.schemaname = 'storage' and x.tablename = 'objects' and x.policyname in ('branding_insert', 'branding_update')) = 2 then 'TAMAM' else 'DUR: beklenen iki kural yok' end
  union all
  select 6, 'Platform yöneticisi için iki adımlı doğrulama zorunlu mu',
         coalesce((select ps.require_platform_admin_mfa::text from public.platform_settings ps where ps.id), 'satır yok'),
         case when coalesce((select ps.require_platform_admin_mfa::text from public.platform_settings ps where ps.id), 'satır yok') = 'true' then 'BİLGİ' else 'BİLGİ: zorunluluk KAPALI; sahip gözden geçirmeli' end
  union all
  select 7, 'Bir ofisteki en çok marka dosyası (yeni sınır 200)',
         (select coalesce(max(n), 0) from (select count(*) as n from storage.objects o where o.bucket_id = 'branding' and o.name like 'organizations/%' group by split_part(o.name, '/', 2)) x)::text,
         case when (select coalesce(max(n), 0) from (select count(*) as n from storage.objects o where o.bucket_id = 'branding' and o.name like 'organizations/%' group by split_part(o.name, '/', 2)) x) >= 200 then 'DUR: sınıra ulaşmış ofis var; önce kullanılmayan dosyalar temizlenmeli' else 'TAMAM' end
  union all
  select 8, 'Kalıp dışı marka dosyası (dokunulmaz)',
         (select count(*) from storage.objects o where o.bucket_id = 'branding' and o.name !~ '^organizations/[0-9a-f-]{36}/branding/(logo|logo_mobile|favicon|hero|og)-[0-9a-f]{16}-[0-9]{1,5}x[0-9]{1,5}[.](png|jpg)$')::text,
         'BİLGİ: 0 değilse sahip bakmalı'
) kontroller
order by sira;
