-- =============================================================================
-- Sunumdan gelen randevu isteğinin ataması (supabase/pending/20270614000008_presentation_request_assign.sql, SR) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Beklenen: 1–2 TAMAM; 3–5, 02'nin 2–4. satırlarıyla AYNI.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'present_request_appointment: security definer, boş search_path, yeni gövde' as kontrol, coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text)')), 'yok') as deger,
         case when exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text)') and p.prosecdef and p.proconfig @> array['search_path=""']
              and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = '0bfc2fc3d5c140dc2e5a2da12ca0020b') then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Yetkiler: yalnız sunucu (service_role) çağırır', case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text)')) is null then 'yok' else (not has_function_privilege('anon', 'public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text)', 'execute') and not has_function_privilege('authenticated', 'public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text)', 'execute')
              and has_function_privilege('service_role', 'public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text)', 'execute'))::text end,
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text)')) is not null and (not has_function_privilege('anon', 'public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text)', 'execute') and not has_function_privilege('authenticated', 'public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text)', 'execute')
              and has_function_privilege('service_role', 'public.present_request_appointment(text,bytea,uuid,uuid,text,text,text,text,timestamptz,boolean,bytea,text,text)', 'execute')) then 'TAMAM' else 'HATA' end
  union all
  select 3, 'Sunumdan gelmiş sahipsiz talep: toplam / açık (02 satır 2)', (select count(*) from public.leads l where l.details ->> 'presentation' = 'true' and l.assigned_to is null and l.deleted_at is null)::text || ' / ' || (select count(*) from public.leads l where l.details ->> 'presentation' = 'true' and l.assigned_to is null and l.deleted_at is null and l.status not in ('closed', 'cancelled'))::text, 'BİLGİ: betik eski talepleri değiştirmez'
  union all
  select 4, 'Talep / atanmış talep sayısı (02 satır 3)', (select count(*)::text || ' / ' || count(assigned_to)::text from public.leads), 'BİLGİ'
  union all
  select 5, 'karay_schema_version() (değişmemeli)', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end, 'BİLGİ'
) kontroller
order by sira;
