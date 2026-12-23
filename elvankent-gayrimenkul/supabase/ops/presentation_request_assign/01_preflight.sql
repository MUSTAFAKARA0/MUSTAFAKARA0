-- =============================================================================
-- Sunumdan gelen randevu isteğinin ataması (supabase/pending/20270614000008_presentation_request_assign.sql, SR) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Yalnız sayı ve gövde özeti yazar; ad, telefon ya da kimlik yazmaz. 5. satır bilgi içindir: 03 eski talepleri DEĞİŞTİRMEZ.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)' else 'demo işareti yok' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu?' as durum
  union all
  select 2, 'Şema sürümü — karay_schema_version()  [KAYDET]', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end,
         case when case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end between '20261018000001' and '99999999999999'
              then 'TAMAM (bu betik sürümü DEĞİŞTİRMEZ)' else 'DUR: şema sürümü en az 20261018000001 olmalı' end
  union all
  select 3, 'Ön koşul: Akıllı Sunum (presentations) ve kapsam / bildirim nesneleri', (to_regclass('public.collections') is not null and to_regclass('public.collection_appointment_requests') is not null
            and to_regclass('public.notifications') is not null and to_regclass('public.crm_settings') is not null
            and to_regprocedure('public.crm_lead_mine(uuid)') is not null and to_regprocedure('public.crm_notify_assignee()') is not null)::text,
         case when (to_regclass('public.collections') is not null and to_regclass('public.collection_appointment_requests') is not null
            and to_regclass('public.notifications') is not null and to_regclass('public.crm_settings') is not null
            and to_regprocedure('public.crm_lead_mine(uuid)') is not null and to_regprocedure('public.crm_notify_assignee()') is not null) then 'TAMAM' else 'DUR: önce presentations ve ön koşulları uygulanmalı' end
  union all
  select 4, 'present_request_appointment gövdesi  [KAYDET]', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text)')), 'yok'),
         case (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text)'))
              when '860a340a60f0a8848fff65eed999d4f6' then 'TAMAM (20270301000001 tanımı)'
              when '77def9295f97f264ba2a948fa359bcd1' then 'BİLGİ: SR zaten uygulanmış; 03 yeniden kurar (zararsız)'
              else 'DUR: beklenmeyen tanım' end
  union all
  select 5, 'Sunumdan gelmiş, bugün sorumlusu olmayan talep: toplam / açık olan', (select count(*) from public.leads l where l.details ->> 'presentation' = 'true' and l.assigned_to is null and l.deleted_at is null)::text || ' / ' || (select count(*) from public.leads l where l.details ->> 'presentation' = 'true' and l.assigned_to is null and l.deleted_at is null and l.status not in ('closed', 'cancelled'))::text,
         'BİLGİ: 03 bunları DEĞİŞTİRMEZ; sahip ya da yönetici panelden atar'
) kontroller
order by sira;
