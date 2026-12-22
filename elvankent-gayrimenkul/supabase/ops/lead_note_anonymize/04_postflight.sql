-- =============================================================================
-- KVKK: anonimleştirilen müşterinin talep kayıp notu (supabase/pending/20270614000001_lead_note_anonymize.sql, LN) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'leads_lost_note_scrub: definer, boş search_path, istemci çalıştıramaz, gövde özeti · tetikleyici zz_lead_lost_note_scrub (güncellemeden önce, satır başına)' as kontrol,
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.leads_lost_note_scrub()')), 'yok') as deger,
         case when (to_regprocedure('public.leads_lost_note_scrub()') is not null and (select prosecdef from pg_proc where oid = to_regprocedure('public.leads_lost_note_scrub()')) and coalesce((select array_to_string(proconfig, ',') from pg_proc where oid = to_regprocedure('public.leads_lost_note_scrub()')), '') = 'search_path=""' and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.leads_lost_note_scrub()')), 'yok') = '9f2f73d2d117ef9e6dfc1032a49017db' and (select count(*) from pg_trigger t where t.tgname = 'zz_lead_lost_note_scrub' and not t.tgisinternal and t.tgrelid = to_regclass('public.leads') and t.tgenabled = 'O' and t.tgtype = 19) = 1 and not has_function_privilege('anon', to_regprocedure('public.leads_lost_note_scrub()'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.leads_lost_note_scrub()'), 'execute')) then 'TAMAM' else 'HATA: beklenen durum değil (05 ile geri alın ya da inceleyin)' end as durum
  union all
  select 2, 'Anonim müşterinin notu olan talep sayısı (0 olmalı)', (select count(*) from public.leads l where l.lost_note is not null and exists (select 1 from public.customers c where c.id = l.customer_id and c.anonymized_at is not null))::text,
         case when (select count(*) from public.leads l where l.lost_note is not null and exists (select 1 from public.customers c where c.id = l.customer_id and c.anonymized_at is not null)) = 0 then 'TAMAM' else 'HATA: anonim müşterinin notu kaldı' end
  union all
  select 3, 'Tetikleyici sırası: zz_lead_lost_note_scrub, leads üzerindeki son BEFORE UPDATE tetikleyicisi', coalesce((select max(t.tgname) from pg_trigger t where t.tgrelid = to_regclass('public.leads') and not t.tgisinternal and (t.tgtype & 2) = 2 and (t.tgtype & 16) = 16), 'yok'),
         case when (select max(t.tgname) from pg_trigger t where t.tgrelid = to_regclass('public.leads') and not t.tgisinternal and (t.tgtype & 2) = 2 and (t.tgtype & 16) = 16) = 'zz_lead_lost_note_scrub' then 'TAMAM' else 'HATA: başka bir BEFORE UPDATE tetikleyicisi sonra çalışıyor (notu geri yazabilir)' end
  union all
  select 4, 'Talep sayısı (02 satır 2 ile AYNI olmalı)', (select count(*) from public.leads)::text, 'BİLGİ'
  union all
  select 5, 'karay_schema_version() (değişmemeli)', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ'
) kontroller
order by sira;
