-- =============================================================================
-- CRM ve üyelik bütünlüğü (CB) (supabase/pending/20270615000003_crm_integrity.sql) — 1/5 ÖN KONTROL (KAPI)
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
  select 3, 'crm_claim_lead(uuid) gövdesi  [KAYDET]',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_claim_lead(uuid)')), 'yok'),
         case (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_claim_lead(uuid)'))
              when '0224266b6106e16daef94be8b05d96c7' then 'TAMAM (20261209000001 tanımı)'
              when 'e1c83c1143dfc50f79da3054cbe98cde' then 'BİLGİ: zaten uygulanmış; 03 yeniden kurar'
              else 'DUR: beklenmeyen tanım (ön koşul modülü eksik ya da gövde farklı)' end
  union all
  select 4, 'crm_customer_system_columns_guard() gövdesi  [KAYDET]',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_customer_system_columns_guard()')), 'yok'),
         case (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_customer_system_columns_guard()'))
              when 'dab1655c76bf01abdae3eb3809274ae6' then 'TAMAM (20261209000001 tanımı)'
              when 'a96748e2204d7822ebc8a493ed583124' then 'BİLGİ: zaten uygulanmış; 03 yeniden kurar'
              else 'DUR: beklenmeyen tanım (ön koşul modülü eksik ya da gövde farklı)' end
  union all
  select 5, 'organization_members_target_guard() gövdesi  [KAYDET]',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.organization_members_target_guard()')), 'yok'),
         case (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.organization_members_target_guard()'))
              when '25e0889890a805e1fdd52bb5ed8d1cbb' then 'TAMAM (20261108000002 tanımı)'
              when 'b17785073b5bffc8ac183e89e06b367d' then 'BİLGİ: zaten uygulanmış; 03 yeniden kurar'
              else 'DUR: beklenmeyen tanım (ön koşul modülü eksik ya da gövde farklı)' end
  union all
  select 6, 'Oturumla silinebilen CRM tablosu (müşteri, talep, randevu)',
         (select count(*) from (values ('public.customers'), ('public.leads'), ('public.appointments')) t(ad) where has_table_privilege('authenticated', t.ad, 'delete'))::text,
         'BİLGİ: 03 sonrası 0'
  union all
  select 7, 'Birden çok ofiste üyeliği olan kişi',
         (select count(*) from (select user_id from public.organization_members group by user_id having count(*) > 1) x)::text,
         'BİLGİ'
  union all
  select 8, 'Etkin sahibi olmayan etkin ofis',
         (select count(*) from public.organizations o where o.status = 'active' and not exists (select 1 from public.organization_members m where m.organization_id = o.id and m.role = 'owner' and m.status = 'active'))::text,
         'BİLGİ'
  union all
  select 9, 'Havuzda, müşterisi etkin üyeye atanmış sahipsiz talep (havuz kipindeki ofisler)',
         (select count(*) from public.leads l join public.customers c on c.id = l.customer_id join public.crm_settings s on s.organization_id = l.organization_id join public.organization_members m on m.organization_id = l.organization_id and m.user_id = c.assigned_to and m.status = 'active' where s.agent_scope = 'own_pool' and l.assigned_to is null and l.deleted_at is null and l.status not in ('closed', 'cancelled'))::text,
         'BİLGİ: bunları artık sahip / yönetici atar'
) kontroller
order by sira;
