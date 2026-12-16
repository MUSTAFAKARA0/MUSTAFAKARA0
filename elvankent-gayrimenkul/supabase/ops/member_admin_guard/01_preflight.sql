-- =============================================================================
-- Ekip yönetimi: yönetici başka yöneticiyi yönetemez (supabase/pending/20270315000001_member_admin_guard.sql, MG) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)' else 'İşaret yok (canlı ya da işaretsiz kopya)' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu?' as durum
  union all
  select 2, 'Şema sürümü — karay_schema_version()  [KAYDET]', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         case when (to_regprocedure('public.karay_schema_version()') is not null and (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) >= '20261018000001') then 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' else 'DUR: şema sürümü en az 20261018000001 olmalı' end
  union all
  select 3, 'Ön koşul: üyelik kuralı (organization_members_guard tetikleyicisi) ve is_super_admin', ((select count(*) from pg_trigger t where t.tgname = 'organization_members_guard' and not t.tgisinternal and t.tgrelid = to_regclass('public.organization_members')) = 1 and to_regprocedure('public.is_super_admin()') is not null)::text,
         case when ((select count(*) from pg_trigger t where t.tgname = 'organization_members_guard' and not t.tgisinternal and t.tgrelid = to_regclass('public.organization_members')) = 1 and to_regprocedure('public.is_super_admin()') is not null) then 'TAMAM' else 'DUR: temel üyelik kuralı bulunamadı' end
  union all
  select 4, 'MG uygulanmış mı — organization_members_admin_guard  [KAYDET]', (to_regprocedure('public.organization_members_admin_guard()') is not null)::text, case when to_regprocedure('public.organization_members_admin_guard()') is null then 'TAMAM (henüz yok)' else 'BİLGİ: zaten var' end
  union all
  select 5, 'Üye / yönetici sayısı (veri değişmez)', (select count(*) from public.organization_members)::text || ' / ' || (select count(*) from public.organization_members where role = 'admin')::text, 'BİLGİ'
  union all
  select 6, 'Birden çok yöneticisi olan ofis sayısı (kuralın fiilen etkilediği ofisler)', (select count(*) from (select organization_id from public.organization_members where role = 'admin' group by organization_id having count(*) > 1) x)::text, 'BİLGİ'
) kontroller
order by sira;
