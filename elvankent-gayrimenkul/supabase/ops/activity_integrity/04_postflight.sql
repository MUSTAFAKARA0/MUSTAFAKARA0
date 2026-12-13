-- =============================================================================
-- Etkinlik kaydı bütünlüğü ve talep devri kaydı (supabase/pending/20270115000001_activity_integrity.sql, P2-E, AI) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Tetikleyiciler (a0 etkinlik bütünlüğü, zz devir kaydı) ve yürürlük anı' as kontrol,
         coalesce((select activity_integrity_since::text from public.platform_settings where id), 'yok') as deger,
         case when (exists (select 1 from pg_trigger where tgrelid = to_regclass('public.lead_activities') and tgname = 'a0_activity_integrity' and not tgisinternal) and exists (select 1 from pg_trigger where tgrelid = to_regclass('public.leads') and tgname = 'zz_lead_assignment_log' and not tgisinternal)
          and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'platform_settings' and column_name = 'activity_integrity_since')
          and (select activity_integrity_since is not null from public.platform_settings where id)) then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Fonksiyonlar: gövde özeti, invoker / definer, istemci çalıştıramaz; etkinlik güncelleme / silme kapalı',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_activity_integrity()')), 'yok') || ' · ' || coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_lead_assignment_log()')), 'yok'),
         case when ((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_activity_integrity()')) is not distinct from '17467d07badd588a0cfadbc48621e4cf' and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.crm_lead_assignment_log()')) is not distinct from 'a4efc7d8065e82b32f468ca1ccf242af'
          and not (select prosecdef from pg_proc where oid = to_regprocedure('public.crm_activity_integrity()'))
          and (select prosecdef from pg_proc where oid = to_regprocedure('public.crm_lead_assignment_log()'))
          and not has_function_privilege('authenticated', 'public.crm_activity_integrity()', 'execute')
          and not has_function_privilege('authenticated', 'public.crm_lead_assignment_log()', 'execute')
          and not has_table_privilege('authenticated', 'public.lead_activities', 'update') and not has_table_privilege('authenticated', 'public.lead_activities', 'delete')) then 'TAMAM' else 'HATA' end
  union all
  select 3, 'Zaman çizelgesi fonksiyonu (devir satırları)', (to_regprocedure('public.crm_customer_timeline(uuid,integer)') is not null)::text,
         case when position('''assignment''' in coalesce((select prosrc from pg_proc where oid = to_regprocedure('public.crm_customer_timeline(uuid,integer)')), '')) > 0 then 'TAMAM' else 'HATA' end
  union all
  select 4, 'Müşteri / talep / etkinlik sayısı (02 satır 2 ile AYNI olmalı — geriye dönük kayıt yok)', (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.leads)::text || ' / ' || (select count(*) from public.lead_activities)::text, 'BİLGİ'
  union all
  select 5, 'En son talep güncellemesi · en son etkinlik (02 satır 3 ile aynı olmalı)', coalesce((select max(updated_at)::text from public.leads), '—') || ' · ' || coalesce((select max(created_at)::text from public.lead_activities), '—'), 'BİLGİ'
  union all
  select 6, 'karay_schema_version() (değişmemeli)', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ'
) kontroller
order by sira;
