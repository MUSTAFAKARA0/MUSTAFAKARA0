-- =============================================================================
-- CRM ve üyelik bütünlüğü (CB) (supabase/pending/20270615000003_crm_integrity.sql) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Beklenen: HATA satırı yok, 1. satır TAMAM.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'crm_claim_lead yeni gövde' as kontrol,
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_claim_lead(uuid)')), 'yok') as deger,
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_claim_lead(uuid)')) = 'e1c83c1143dfc50f79da3054cbe98cde' then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'crm_customer_system_columns_guard yeni gövde',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_customer_system_columns_guard()')), 'yok'),
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_customer_system_columns_guard()')) = 'a96748e2204d7822ebc8a493ed583124' then 'TAMAM' else 'HATA' end
  union all
  select 3, 'record_system_columns_guard gövdesi ve dört tetikleyici',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.record_system_columns_guard()')), 'yok') || ' · ' || (select count(*) from pg_trigger t where t.tgname = 'ab_record_system_columns' and t.tgenabled = 'O' and t.tgrelid in (to_regclass('public.properties'), to_regclass('public.leads'), to_regclass('public.collections'), to_regclass('public.appointments')))::text,
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.record_system_columns_guard()')) = '4220516fdec54cea97b09311f7d6725a' and (select count(*) from pg_trigger t where t.tgname = 'ab_record_system_columns' and t.tgenabled = 'O' and t.tgrelid in (to_regclass('public.properties'), to_regclass('public.leads'), to_regclass('public.collections'), to_regclass('public.appointments'))) = 4 then 'TAMAM' else 'HATA' end
  union all
  select 4, 'organization_members_target_guard yeni gövde ve tetikleyici',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.organization_members_target_guard()')), 'yok') || ' · ' || (select count(*) from pg_trigger t where t.tgname = 'organization_members_target_guard' and t.tgenabled = 'O' and t.tgrelid = to_regclass('public.organization_members') and pg_get_triggerdef(t.oid) like '%UPDATE OF user_id, organization_id%')::text,
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.organization_members_target_guard()')) = 'b17785073b5bffc8ac183e89e06b367d' and (select count(*) from pg_trigger t where t.tgname = 'organization_members_target_guard' and t.tgenabled = 'O' and t.tgrelid = to_regclass('public.organization_members') and pg_get_triggerdef(t.oid) like '%UPDATE OF user_id, organization_id%') = 1 then 'TAMAM' else 'HATA' end
  union all
  select 5, 'Oturumla silinebilen CRM tablosu',
         (select count(*) from (values ('public.customers'), ('public.leads'), ('public.appointments')) t(ad) where has_table_privilege('authenticated', t.ad, 'delete'))::text,
         case when (select count(*) from (values ('public.customers'), ('public.leads'), ('public.appointments')) t(ad) where has_table_privilege('authenticated', t.ad, 'delete')) = 0 then 'TAMAM' else 'HATA' end
  union all
  select 6, 'Müşteri / talep / randevu sayısı (arada kayıt gelmediyse 02 ile AYNI)',
         (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text || ' / ' || (select count(*) from public.appointments)::text,
         'BİLGİ'
) kontroller
order by sira;
