-- =============================================================================
-- Site durumu ve herkese açık okuma kapsamı (supabase/pending/20270616000003_site_visibility.sql, SD) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Çıktının TAMAMINI saklayın. "durum" sütununda DUR varsa 03 UYGULANMAZ. Kişi verisi yazdırılmaz.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol, case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)' else 'İşaret yok (canlı ya da işaretsiz kopya)' end as deger, 'BİLGİ: uygulamanın kullandığı proje bu mu?' as durum
  union all
  select 2, 'Şema sürümü — karay_schema_version()  [KAYDET]', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, case when to_regprocedure('public.karay_schema_version()') is not null and case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end >= '20261018000001' then 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' else 'DUR: şema sürümü en az 20261018000001 olmalı' end
  union all
  select 3, 'active_org_ids() gövde özeti  [KAYDET]', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.active_org_ids()')), 'yok'), case coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.active_org_ids()')), 'yok') when 'fdc36fe7bd0aafe8409cce21d6cff54b' then 'TAMAM: değişecek sürüm' when 'f5b3a8c33248ec072baa90019f418200' then 'BİLGİ: zaten uygulanmış; 03 zararsız' else 'DUR: gövde incelenen sürüm değil' end
  union all
  select 4, 'public_site_config(uuid) gövde özeti  [KAYDET]', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.public_site_config(uuid)')), 'yok'), case coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.public_site_config(uuid)')), 'yok') when '4e29372f8963c7cfd663b5f443a9066b' then 'TAMAM: değişecek sürüm' when 'eacafd6581301a5596dc202d70030f10' then 'BİLGİ: zaten uygulanmış; 03 zararsız' else 'DUR: gövde incelenen sürüm değil' end
  union all
  select 5, 'İki fonksiyonun kipi ve arama yolu', (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.active_org_ids()'), to_regprocedure('public.public_site_config(uuid)')) and p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=""'])::text, case when (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.active_org_ids()'), to_regprocedure('public.public_site_config(uuid)')) and p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=""']) = 2 then 'TAMAM' else 'DUR: security definer, stable ya da boş search_path değil' end
  union all
  select 6, 'Gereken fonksiyonlar: member_org_ids, is_super_admin, auth.role, org_entitlement_core', case when (to_regprocedure('public.member_org_ids()') is not null and to_regprocedure('public.is_super_admin()') is not null and to_regprocedure('auth.role()') is not null and to_regprocedure('public.org_entitlement_core(uuid)') is not null) then 'var' else 'eksik' end, case when (to_regprocedure('public.member_org_ids()') is not null and to_regprocedure('public.is_super_admin()') is not null and to_regprocedure('auth.role()') is not null and to_regprocedure('public.org_entitlement_core(uuid)') is not null) then 'TAMAM' else 'DUR: önceki paketler eksik' end
  union all
  select 7, 'Yayında olmayan etkin ofis sayısı', (select count(*) from public.organizations o join public.site_configs c on c.organization_id = o.id and c.site_status <> 'active' where o.status = 'active')::text, 'BİLGİ'
  union all
  select 8, 'Uygulama kodu', 'veritabanından okunamaz', 'BİLGİ: README, "Kod sırası" satırındaki sürüm yayında olmalı'
) kontrol
order by sira;
